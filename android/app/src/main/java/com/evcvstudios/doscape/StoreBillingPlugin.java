package com.evcvstudios.doscape;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.json.JSONException;

/**
 * Google Play Billing for DOSCAPE (src/billing/nativePlugin.ts is the other half;
 * the iOS twin is ios/App/App/StoreBillingPlugin.swift, with the same methods).
 * Adapted from the TardiGeddon PlayBillingPlugin, extended for subscriptions,
 * consumables (consume) and restore. The app only starts purchases and reports
 * their tokens: the LOCKNET server checks each one with Google, and only then
 * does the app call finish() (consume a hint pack, acknowledge the rest).
 */
@CapacitorPlugin(name = "StoreBilling")
public class StoreBillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private BillingClient client;
    private boolean connecting = false;
    private final List<PluginCall> waitingCalls = new ArrayList<>();
    private final List<Runnable> waitingWork = new ArrayList<>();
    private final Map<String, ProductDetails> details = new HashMap<>();
    /** The buy() waiting for Google's answer. */
    private PluginCall buying;
    private String buyingId;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .build();
    }

    /** Run once connected to Google Play (connecting first if needed). */
    private void ready(PluginCall call, Runnable then) {
        if (client.isReady()) {
            then.run();
            return;
        }
        waitingCalls.add(call);
        waitingWork.add(then);
        if (connecting) return;
        connecting = true;
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                connecting = false;
                List<PluginCall> calls = new ArrayList<>(waitingCalls);
                List<Runnable> work = new ArrayList<>(waitingWork);
                waitingCalls.clear();
                waitingWork.clear();
                boolean ok = result.getResponseCode() == BillingResponseCode.OK;
                for (int i = 0; i < calls.size(); i++) {
                    if (ok) work.get(i).run();
                    else calls.get(i).reject("Google Play isn't available: " + result.getDebugMessage());
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                // The next call connects again.
            }
        });
    }

    private static List<String> strings(JSArray a) throws JSONException {
        List<String> out = new ArrayList<>();
        if (a != null) for (Object o : a.toList()) out.add(String.valueOf(o));
        return out;
    }

    private static String priceOf(ProductDetails pd) {
        ProductDetails.OneTimePurchaseOfferDetails one = pd.getOneTimePurchaseOfferDetails();
        if (one != null) return one.getFormattedPrice();
        List<ProductDetails.SubscriptionOfferDetails> offers = pd.getSubscriptionOfferDetails();
        if (offers == null || offers.isEmpty()) return null;
        List<ProductDetails.PricingPhase> phases = offers.get(0).getPricingPhases().getPricingPhaseList();
        return phases.isEmpty() ? null : phases.get(phases.size() - 1).getFormattedPrice();
    }

    /** Prices for these product ids, in the player's currency. params: { inapp: string[], subs: string[] } */
    @PluginMethod
    public void products(PluginCall call) {
        List<String> inapp;
        List<String> subs;
        try {
            inapp = strings(call.getArray("inapp"));
            subs = strings(call.getArray("subs"));
        } catch (JSONException e) {
            call.reject("bad ids");
            return;
        }
        ready(call, () -> {
            JSArray out = new JSArray();
            int[] left = { (inapp.isEmpty() ? 0 : 1) + (subs.isEmpty() ? 0 : 1) };
            if (left[0] == 0) {
                JSObject res = new JSObject();
                res.put("products", out);
                call.resolve(res);
                return;
            }
            boolean[] failed = { false };
            for (int pass = 0; pass < 2; pass++) {
                List<String> ids = pass == 0 ? inapp : subs;
                String type = pass == 0 ? ProductType.INAPP : ProductType.SUBS;
                if (ids.isEmpty()) continue;
                List<QueryProductDetailsParams.Product> list = new ArrayList<>();
                for (String id : ids) list.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(type).build());
                client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(list).build(), (result, found) -> {
                    synchronized (out) {
                        if (failed[0]) return;
                        if (result.getResponseCode() != BillingResponseCode.OK) {
                            failed[0] = true;
                            call.reject("Couldn't get prices from Google Play: " + result.getDebugMessage());
                            return;
                        }
                        for (ProductDetails pd : found.getProductDetailsList()) {
                            details.put(pd.getProductId(), pd);
                            String price = priceOf(pd);
                            if (price == null) continue;
                            JSObject o = new JSObject();
                            o.put("id", pd.getProductId());
                            o.put("price", price);
                            out.put(o);
                        }
                        if (--left[0] == 0) {
                            JSObject res = new JSObject();
                            res.put("products", out);
                            call.resolve(res);
                        }
                    }
                });
            }
        });
    }

    /** Show Google's payment sheet for one product. params: { id, type: 'inapp'|'subs', account? } */
    @PluginMethod
    public void buy(PluginCall call) {
        String id = call.getString("id");
        String type = call.getString("type", "inapp");
        String account = call.getString("account", "");
        ProductDetails pd = id == null ? null : details.get(id);
        if (pd == null) {
            call.reject("Unknown product: ask for its price first");
            return;
        }
        if (buying != null) {
            call.reject("A purchase is already open");
            return;
        }
        BillingFlowParams.ProductDetailsParams.Builder item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(pd);
        if ("subs".equals(type)) {
            List<ProductDetails.SubscriptionOfferDetails> offers = pd.getSubscriptionOfferDetails();
            if (offers == null || offers.isEmpty()) {
                call.reject("This subscription has no base plan in Play Console");
                return;
            }
            item.setOfferToken(offers.get(0).getOfferToken());
        }
        BillingFlowParams.Builder params = BillingFlowParams.newBuilder().setProductDetailsParamsList(List.of(item.build()));
        // Ties the purchase to the player's account when signed in to LOCKNET.
        if (!account.isEmpty()) params.setObfuscatedAccountId(account);
        ready(call, () -> {
            buying = call;
            buyingId = id;
            getActivity().runOnUiThread(() -> {
                BillingResult r = client.launchBillingFlow(getActivity(), params.build());
                if (r.getResponseCode() != BillingResponseCode.OK && buying == call) {
                    buying = null;
                    call.reject("Couldn't open Google Play: " + r.getDebugMessage());
                }
            });
        });
    }

    /** Both product types' purchases, then `done`. */
    private void queryAll(PluginCall call, Consumer<List<Purchase>> done) {
        ready(call, () -> {
            List<Purchase> all = new ArrayList<>();
            int[] left = { 2 };
            boolean[] failed = { false };
            for (String type : new String[] { ProductType.INAPP, ProductType.SUBS }) {
                client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(type).build(), (result, purchases) -> {
                    synchronized (all) {
                        if (failed[0]) return;
                        if (result.getResponseCode() != BillingResponseCode.OK) {
                            failed[0] = true;
                            call.reject("Couldn't check Google Play: " + result.getDebugMessage());
                            return;
                        }
                        all.addAll(purchases);
                        if (--left[0] == 0) done.accept(all);
                    }
                });
            }
        });
    }

    /** Purchases not finished yet: not acknowledged (non-consumables, subscriptions) or not consumed (hint packs). */
    @PluginMethod
    public void unfinished(PluginCall call) {
        queryAll(call, (purchases) -> {
            JSArray out = new JSArray();
            for (Purchase p : purchases) if (!p.isAcknowledged()) out.put(toJs(p));
            JSObject res = new JSObject();
            res.put("purchases", out);
            call.resolve(res);
        });
    }

    /** Everything this Google account owns right now (for Restore). `sync` is Apple-only and ignored here. */
    @PluginMethod
    public void owned(PluginCall call) {
        queryAll(call, (purchases) -> {
            JSArray out = new JSArray();
            for (Purchase p : purchases) if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) out.put(toJs(p));
            JSObject res = new JSObject();
            res.put("purchases", out);
            call.resolve(res);
        });
    }

    /** The server has granted it: consume a hint pack (so it can be bought again), acknowledge the rest. */
    @PluginMethod
    public void finish(PluginCall call) {
        String token = call.getString("token");
        boolean consume = Boolean.TRUE.equals(call.getBoolean("consume", false));
        if (token == null || token.isEmpty()) {
            call.reject("No such purchase.");
            return;
        }
        ready(call, () -> {
            if (consume) {
                client.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(), (result, t) -> settle(call, result));
            } else {
                client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(), (result) -> settle(call, result));
            }
        });
    }

    private static void settle(PluginCall call, BillingResult result) {
        int code = result.getResponseCode();
        // Already finished earlier (e.g. the app closed after finishing): that is fine.
        if (code == BillingResponseCode.OK || code == BillingResponseCode.ITEM_NOT_OWNED) call.resolve();
        else call.reject("Google Play: " + result.getDebugMessage() + " (" + code + ")");
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        PluginCall call = buying;
        String wanted = buyingId;
        buying = null;
        buyingId = null;
        if (call == null) {
            // A purchase finished outside buy() (e.g. a pending payment went through): tell the game.
            notifyListeners("purchasesUpdated", new JSObject());
            return;
        }
        int code = result.getResponseCode();
        JSObject res = new JSObject();
        if (code == BillingResponseCode.OK && purchases != null && !purchases.isEmpty()) {
            Purchase chosen = purchases.get(0);
            for (Purchase p : purchases) if (wanted != null && p.getProducts().contains(wanted)) chosen = p;
            res = toJs(chosen);
            res.put("status", chosen.getPurchaseState() == Purchase.PurchaseState.PURCHASED ? "purchased" : "pending");
        } else if (code == BillingResponseCode.USER_CANCELED) {
            res.put("status", "cancelled");
        } else if (code == BillingResponseCode.ITEM_ALREADY_OWNED) {
            // An earlier purchase that was never finished: the app recovers it from unfinished().
            res.put("status", "owned");
        } else {
            call.reject("Google Play: " + result.getDebugMessage() + " (" + code + ")");
            return;
        }
        call.resolve(res);
    }

    private static JSObject toJs(Purchase p) {
        JSObject o = new JSObject();
        o.put("id", p.getProducts().isEmpty() ? "" : p.getProducts().get(0));
        o.put("token", p.getPurchaseToken());
        o.put("transactionId", p.getOrderId() == null ? p.getPurchaseToken() : p.getOrderId());
        o.put("pending", p.getPurchaseState() == Purchase.PurchaseState.PENDING);
        o.put("acknowledged", p.isAcknowledged());
        return o;
    }
}
