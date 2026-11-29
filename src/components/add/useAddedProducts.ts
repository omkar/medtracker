"use client";

import { useSyncExternalStore } from "react";
import {
  getAddedProductsServerSnapshot,
  getAddedProductsSnapshot,
  subscribeAddedProducts,
  type AddedProductsSnapshot,
} from "./addedProducts";

/** The locally stored list, re-read whenever this tab or another one writes it. */
export function useAddedProducts(): AddedProductsSnapshot {
  return useSyncExternalStore(
    subscribeAddedProducts,
    getAddedProductsSnapshot,
    getAddedProductsServerSnapshot,
  );
}
