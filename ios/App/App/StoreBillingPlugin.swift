import Capacitor
import Foundation
import StoreKit

/// Apple's in-app purchase for DOSCAPE (StoreKit 2): the native half of
/// src/billing/nativePlugin.ts. The Android twin is StoreBillingPlugin.java and has
/// the same methods. Adapted from the TardiGeddon AppStorePlugin, extended for
/// subscriptions, consumables and restore. The app only starts purchases and
/// passes on what Apple signed (the JWS); the LOCKNET server checks the signature
/// and grants. A purchase is only finished once that is done, so one the server
/// never heard about comes back next time (Transaction.unfinished).
@objc(StoreBillingPlugin)
public class StoreBillingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreBillingPlugin"
    public let jsName = "StoreBilling"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unfinished", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "owned", returnType: CAPPluginReturnPromise),
    ]

    private var updates: Task<Void, Never>?

    override public func load() {
        // Purchases that complete outside a buy (Ask to Buy approved, a renewal, a
        // purchase on another device): the game sends them to the server.
        updates = Task { [weak self] in
            for await _ in Transaction.updates {
                self?.notifyListeners("purchasesUpdated", data: [:])
            }
        }
    }

    deinit {
        updates?.cancel()
    }

    /// Each product's price as the App Store shows it to this player. params: { inapp, subs }
    @objc func products(_ call: CAPPluginCall) {
        let ids = (call.getArray("inapp", String.self) ?? []) + (call.getArray("subs", String.self) ?? [])
        Task {
            do {
                let found = try await Product.products(for: ids)
                call.resolve(["products": found.map { ["id": $0.id, "price": $0.displayPrice] }])
            } catch {
                call.reject("Couldn't get prices from the App Store.")
            }
        }
    }

    /// Apple's payment sheet for one product. `account` (optional, a UUID) ties the purchase to the player's LOCKNET account.
    @objc func buy(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("No such product.")
            return
        }
        let account = call.getString("account").flatMap(UUID.init(uuidString:))
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    call.reject("No such product.")
                    return
                }
                var options: Set<Product.PurchaseOption> = []
                if let account { options.insert(.appAccountToken(account)) }
                switch try await product.purchase(options: options) {
                case .success(let signed):
                    call.resolve(Self.describe(signed).merging(["status": "purchased"]) { _, new in new })
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.resolve(["status": "pending"])
                }
            } catch {
                call.reject("The App Store couldn't take the payment. Please try again.")
            }
        }
    }

    /// Purchases not finished yet, as Apple signed them.
    @objc func unfinished(_ call: CAPPluginCall) {
        Task {
            var purchases: [[String: Any]] = []
            for await signed in Transaction.unfinished {
                purchases.append(Self.describe(signed))
            }
            call.resolve(["purchases": purchases])
        }
    }

    /// Done with: the server has granted it. (Hint packs are consumables; finishing is what consumes them.)
    @objc func finish(_ call: CAPPluginCall) {
        guard let id = call.getString("transactionId").flatMap(UInt64.init) else {
            call.reject("No such purchase.")
            return
        }
        Task {
            for await signed in Transaction.unfinished where signed.unsafePayloadValue.id == id {
                await signed.unsafePayloadValue.finish()
            }
            call.resolve()
        }
    }

    /// What this Apple ID owns now (non-consumables and active subscriptions), for Restore purchases.
    /// With `sync`, Apple checks its servers first (it may ask the player to sign in).
    @objc func owned(_ call: CAPPluginCall) {
        let sync = call.getBool("sync") ?? false
        Task {
            if sync {
                do {
                    try await AppStore.sync()
                } catch {
                    call.reject("The App Store couldn't restore your purchases. Please try again.")
                    return
                }
            }
            var purchases: [[String: Any]] = []
            for await signed in Transaction.currentEntitlements {
                purchases.append(Self.describe(signed))
            }
            call.resolve(["purchases": purchases])
        }
    }

    /// What the app needs: Apple's signed purchase (the server checks the signature,
    /// so the app doesn't need to), and its id and product to finish it.
    private static func describe(_ signed: VerificationResult<Transaction>) -> [String: Any] {
        let t = signed.unsafePayloadValue
        return ["id": t.productID, "token": signed.jwsRepresentation, "transactionId": String(t.id)]
    }
}
