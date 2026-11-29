// The JavaScript half of the in-app purchase plugin: StoreBillingPlugin.swift
// (StoreKit 2) on iOS and StoreBillingPlugin.java (Google Play Billing 8) on Android.
// Both registered under the same name with the same methods, so the rest of the
// code never asks which phone it is on. Adapted from TardiGeddon's AppStore and
// PlayBilling plugins.

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** A purchase as the store reports it. `token` is Apple's signed JWS or Google's purchaseToken. */
export interface NativePurchase {
  id: string;
  token: string;
  transactionId: string;
  /** Waiting for approval or payment (Google; Apple reports these from buy() as 'pending'). */
  pending?: boolean;
  acknowledged?: boolean;
}

export type BuyStatus = 'purchased' | 'pending' | 'cancelled' | 'owned';

export interface StorePlugin {
  /** Each product's price as the store shows it to this player. */
  products(o: { inapp: string[]; subs: string[] }): Promise<{ products: { id: string; price: string }[] }>;
  /** The payment sheet. `account` ties the purchase to a signed-in LOCKNET account. */
  buy(o: { id: string; type: 'inapp' | 'subs'; account?: string }): Promise<{ status: BuyStatus } & Partial<NativePurchase>>;
  /** Purchases the app has not finished yet: the server may not have granted them. */
  unfinished(): Promise<{ purchases: NativePurchase[] }>;
  /** The server has granted it: consume a hint pack, acknowledge/finish the rest. */
  finish(o: { id: string; token: string; transactionId: string; consume: boolean }): Promise<void>;
  /** Everything this store account owns now (non-consumables, active subscriptions). With `sync`, Apple asks its servers first. */
  owned(o: { sync: boolean }): Promise<{ purchases: NativePurchase[] }>;
  addListener(event: 'purchasesUpdated', fn: () => void): Promise<PluginListenerHandle>;
}

/** The plugin, or null in a browser or an app without it built in. */
export function nativeStorePlugin(): StorePlugin | null {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('StoreBilling')) return null;
  return registerPlugin<StorePlugin>('StoreBilling');
}
