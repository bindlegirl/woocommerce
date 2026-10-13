/**
 * External dependencies
 */
import { store } from '@wordpress/interactivity';
import type { AsyncAction } from '@wordpress/interactivity';
import type { Cart, CartItem, ApiErrorResponse } from '@woocommerce/types';
import type {
	Store as StoreNotices,
	Notice,
} from '@woocommerce/stores/store-notices';

/**
 * Internal dependencies
 */
import type { OptimisticCartItem, Store } from './cart-types';

// Stores are locked to prevent 3PD usage until the API is stable.
const universalLock =
	'I acknowledge that using a private store means my plugin will inevitably break on the next store release.';

const { state } = store< Store >( 'woocommerce', {}, { lock: universalLock } );

// Guard to distinguish between optimistic and cart items.
export function isCartItem(
	item: OptimisticCartItem | CartItem
): item is CartItem {
	return 'name' in item;
}

export function isApiErrorResponse(
	res: Response,
	json: unknown
): json is ApiErrorResponse {
	return ! res.ok;
}

export function generateError( error: ApiErrorResponse ): Error {
	return Object.assign( new Error( error.message || 'Unknown error.' ), {
		code: error.code || 'unknown_error',
	} );
}

export const generateErrorNotice = (
	error: Error | ApiErrorResponse
): Notice => ( {
	notice: error.message,
	type: 'error',
	dismissible: true,
} );

const generateInfoNotice = ( message: string ): Notice => ( {
	notice: message,
	type: 'notice',
	dismissible: true,
} );

/**
 * Derives the auto-update and auto-removal info notices from the diff between
 * the post-optimistic cart and the committed server cart.
 *
 * Auto-removal notices fire for lines present in `oldCart` that the server
 * dropped entirely (stock removal, product deletion, etc.). Because
 * `oldCart` is the post-optimistic snapshot, user-initiated removals are
 * already absent and do not produce spurious notices.
 *
 * Auto-update notices fire for server lines whose quantity differs from the
 * post-optimistic snapshot, with one suppression rule: any line whose key
 * appears in `suppressKeys` is skipped unconditionally. The action populates
 * `suppressKeys` with the pre-existing keys of products whose keyless add was
 * exact (server total == pre-add total + posted delta), so a successful keyless
 * add never emits a spurious "quantity changed" notice regardless of which
 * server line received the delta. Genuine server changes (cap, clamp, concurrent
 * mutation) still notify because they make the per-product totals diverge and
 * the keys are left out of the set.
 *
 * Keyed `update-item` changes and `removeCartItem` never populate
 * `suppressKeys` (the parameter defaults to an empty set), so their notice
 * behavior is byte-for-byte unchanged.
 *
 * @param oldCart      The post-optimistic cart snapshot used as the diff baseline.
 * @param newCart      The committed server cart to diff against.
 * @param suppressKeys Keys of pre-existing lines whose product's add was exact;
 *                     these lines are skipped in the auto-UPDATE filter.
 * @return The list of info notices to surface to the shopper.
 */
export const getInfoNoticesFromCartUpdates = (
	oldCart: Store[ 'state' ][ 'cart' ],
	newCart: Cart,
	suppressKeys: Set< string > = new Set()
): Notice[] => {
	const oldItems = oldCart.items;
	const newItems = newCart.items;

	// Items auto-removed by the server (stock change, product deleted, etc.).
	// We pass the optimistic snapshot as oldCart, so user-initiated removals
	// are already absent and do not generate spurious notices here.
	// Filtering on the `isCartItem` type guard first (rather than folding it
	// into a single predicate) narrows the result to `CartItem[]`, so `.name`
	// below type-checks without a cast.
	const autoDeletedToNotify = oldItems
		.filter( isCartItem )
		.filter(
			( old ) => ! newItems.some( ( item ) => old.key === item.key )
		);

	// Items whose quantity was adjusted by the server (stock cap, sold-individually).
	// By default a line is compared optimistic → server, so intentional user
	// changes are already reflected in oldItems and do not trigger this notice.
	// Lines whose key appears in suppressKeys are skipped: the action proved that
	// the product's add was exact (server total == expected total), so any
	// quantity difference on those lines is an intentional add result, not a
	// server-initiated change. Keyed update-item lines and removeCartItem lines
	// are never in suppressKeys, so their notice behavior is unchanged.
	const autoUpdatedToNotify = newItems.filter( ( item ) => {
		if ( ! isCartItem( item ) ) {
			return false;
		}
		if ( suppressKeys.has( item.key ) ) {
			return false; // The action proved this product's add was exact.
		}
		const old = oldItems.find( ( o ) => o.key === item.key );
		return old && item.quantity !== old.quantity;
	} );
	return [
		...autoDeletedToNotify.map( ( item ) =>
			// TODO: move the message template to iAPI config.
			generateInfoNotice(
				'"%s" was removed from your cart.'.replace( '%s', item.name )
			)
		),
		...autoUpdatedToNotify.map( ( item ) =>
			// TODO: move the message template to iAPI config.
			generateInfoNotice(
				'The quantity of "%1$s" was changed to %2$d.'
					.replace( '%1$s', item.name )
					.replace( '%2$d', item.quantity.toString() )
			)
		),
	];
};

/**
 * The `showNoticeError` and `updateNotices` actions, in the shape of a store
 * definition. They are registered on the `woocommerce` store.
 */
export const noticesDefinition = {
	actions: {
		*showNoticeError(
			error: Error | ApiErrorResponse
		): AsyncAction< void > {
			// Todo: Use the module exports instead of `store()` once the store-notices
			// store is public.
			yield import( '@woocommerce/stores/store-notices' );
			const { actions: noticeActions } = store< StoreNotices >(
				'woocommerce/store-notices',
				{},
				{
					lock: 'I acknowledge that using a private store means my plugin will inevitably break on the next store release.',
				}
			);

			const { code, message } = error as ApiErrorResponse;

			const userFriendlyMessage =
				state.errorMessages?.[ code ] || message;

			// Todo: Check what should happen if the notice is already displayed.
			noticeActions.addNotice( {
				notice: userFriendlyMessage,
				type: 'error',
				dismissible: true,
			} );

			// Emits console.error for troubleshooting.
			// eslint-disable-next-line no-console
			console.error( error );
		},

		*updateNotices(
			newNotices: Notice[] = [],
			removeOthers = false
		): AsyncAction< void > {
			// Todo: Use the module exports instead of `store()` once the store-notices
			// store is public.
			yield import( '@woocommerce/stores/store-notices' );
			const { state: noticeState, actions: noticeActions } =
				store< StoreNotices >(
					'woocommerce/store-notices',
					{},
					{
						lock: 'I acknowledge that using a private store means my plugin will inevitably break on the next store release.',
					}
				);

			// Todo: Check what should happen if the notice is already displayed.
			const noticeIds = newNotices.map( ( notice ) =>
				noticeActions.addNotice( notice )
			);

			const { notices } = noticeState;
			if ( removeOthers ) {
				notices
					.map( ( { id } ) => id )
					.filter( ( id ) => ! noticeIds.includes( id ) )
					.forEach( ( id ) => noticeActions.removeNotice( id ) );
			}
		},
	},
};
