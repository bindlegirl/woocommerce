/**
 * External dependencies
 */
import { store } from '@wordpress/interactivity';

/**
 * Internal dependencies
 */
import { cartActionsDefinition } from './cart-actions';
import { noticesDefinition } from './notices';
import type { Store } from './cart-types';

export type {
	WooCommerceConfig,
	SelectedAttributes,
	OptimisticCartItem,
	ClientCartItem,
	AddCartItemError,
	AddCartItemOutcome,
	Store,
} from './cart-types';

// Stores are locked to prevent 3PD usage until the API is stable.
const universalLock =
	'I acknowledge that using a private store means my plugin will inevitably break on the next store release.';

// Todo: export this store once the store is public.
const { actions } = store< Store >(
	'woocommerce',
	{
		state: cartActionsDefinition.state,
		actions: {
			...cartActionsDefinition.actions,
			...noticesDefinition.actions,
		},
	},
	{ lock: universalLock }
);

// Trigger initial cart refresh.
void actions.refreshCartItems();

window.addEventListener(
	'wc-blocks_store_sync_required',
	async ( event: Event ) => {
		const customEvent = event as CustomEvent< {
			type: string;
			id: number;
		} >;
		if ( customEvent.detail.type === 'from_@wordpress/data' ) {
			void actions.refreshCartItems();
		}
	}
);
