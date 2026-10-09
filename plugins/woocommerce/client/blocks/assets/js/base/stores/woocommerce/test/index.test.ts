/**
 * External dependencies
 */
import type { ProductResponseItem } from '@woocommerce/types';

type ProductState = {
	products: Record< number, ProductResponseItem >;
	productVariations: Record< number, ProductResponseItem >;
};

/**
 * Evaluates the `woocommerce` store module against the real Interactivity API
 * runtime, on a page whose server data is `serverState` (none when omitted),
 * and returns the state of the `woocommerce` namespace afterwards.
 */
const loadWooCommerceState = async (
	serverState?: ProductState
): Promise< ProductState > => {
	document.body.innerHTML = '';
	if ( serverState ) {
		const script = document.createElement( 'script' );
		script.type = 'application/json';
		script.id = 'wp-script-module-data-@wordpress/interactivity';
		script.textContent = JSON.stringify( {
			state: { woocommerce: serverState },
		} );
		document.body.appendChild( script );
	}

	let state: ProductState | undefined;
	await jest.isolateModulesAsync( async () => {
		const { store } = await import( '@wordpress/interactivity' );
		await import( '../index' );
		state = store(
			'woocommerce',
			{},
			{
				lock: 'I acknowledge that using a private store means my plugin will inevitably break on the next store release.',
			}
		).state;
	} );
	return state as ProductState;
};

describe( 'woocommerce store module', () => {
	beforeAll( () => {
		// jsdom has no Performance Timeline; the Interactivity API reads the
		// navigation entry on load.
		Object.defineProperty( window.performance, 'getEntriesByType', {
			configurable: true,
			value: () => [ { domContentLoadedEventStart: 0 } ],
		} );
	} );

	it( 'registers empty products and productVariations when the page has no server product data', async () => {
		const state = await loadWooCommerceState();

		expect( state.products ).toEqual( {} );
		expect( state.productVariations ).toEqual( {} );
	} );

	it( 'leaves the product data the server hydrated as it is', async () => {
		const product = { id: 42, name: 'Hoodie' } as ProductResponseItem;
		const variation = {
			id: 43,
			name: 'Hoodie - Red',
		} as ProductResponseItem;

		const state = await loadWooCommerceState( {
			products: { 42: product },
			productVariations: { 43: variation },
		} );

		expect( state.products ).toEqual( { 42: product } );
		expect( state.productVariations ).toEqual( { 43: variation } );
	} );
} );
