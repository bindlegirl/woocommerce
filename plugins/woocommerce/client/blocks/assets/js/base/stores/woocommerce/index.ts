/**
 * External dependencies
 */
import { store } from '@wordpress/interactivity';
import type { ProductResponseItem } from '@woocommerce/types';

/**
 * Product data held on the base `woocommerce` store.
 */
export type WooCommerceStoreProductState = {
	/**
	 * Products keyed by product ID, in Store API format.
	 */
	products: Record< number, ProductResponseItem >;
	/**
	 * Product variations keyed by variation ID, in Store API format.
	 */
	productVariations: Record< number, ProductResponseItem >;
};

/**
 * The base `woocommerce` store, as registered by this module.
 */
export type WooCommerceStore = {
	state: WooCommerceStoreProductState;
};

// Stores are locked to prevent 3PD usage until the API is stable.
const universalLock =
	'I acknowledge that using a private store means my plugin will inevitably break on the next store release.';

/**
 * Base `woocommerce` store module.
 *
 * Registers the `woocommerce` namespace with empty `products` and
 * `productVariations` defaults, so pages without server product data read
 * `{}`. State the server hydrated for the namespace is left as it is. This
 * module imports nothing but `@wordpress/interactivity`, so it can be loaded
 * without the cart or products modules.
 */
store< WooCommerceStore >(
	'woocommerce',
	{
		state: {
			products: {},
			productVariations: {},
		},
	},
	{ lock: universalLock }
);
