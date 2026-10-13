/**
 * Internal dependencies
 */
import type { Store } from '../cart';

const CART_URL = 'https://example.com/wp-json/wc/store/v1/cart';

const mockState = {
	restUrl: 'https://example.com/wp-json/',
	nonce: 'test-nonce-123',
} as Store[ 'state' ];

jest.mock(
	'@wordpress/interactivity',
	() => {
		// Every `store()` call returns its namespace's one store object, and
		// each call merges the members it registers into it, replacing any
		// earlier registration of the same member. The `woocommerce` state is
		// the seeded `mockState`.
		const mockStores: Record<
			string,
			{ state: object; actions: Record< string, unknown > }
		> = {};

		// Runs a generator the way the runtime's scope wrapper does: each
		// yielded value is awaited and fed back, and a rejection is routed
		// into the generator.
		const mockRunGenerator = async (
			iterator: Generator< unknown, unknown, unknown >
		): Promise< unknown > => {
			let next = iterator.next();
			while ( ! next.done ) {
				try {
					const resolved = await next.value;
					next = iterator.next( resolved );
				} catch ( error ) {
					next = iterator.throw( error );
				}
			}
			return next.value;
		};

		return {
			getConfig: jest.fn(),
			store: jest.fn(
				(
					name: string,
					definition?: {
						state?: object;
						actions?: Record< string, unknown >;
					}
				) => {
					mockStores[ name ] ??= {
						state: name === 'woocommerce' ? mockState : {},
						actions: {},
					};
					const registered = mockStores[ name ];
					if ( definition?.state ) {
						Object.defineProperties(
							registered.state,
							Object.getOwnPropertyDescriptors( definition.state )
						);
					}
					Object.entries( definition?.actions ?? {} ).forEach(
						( [ actionName, action ] ) => {
							registered.actions[ actionName ] = (
								...args: unknown[]
							) => {
								const result = (
									action as ( ...a: unknown[] ) => unknown
								 )( ...args );
								return typeof result === 'object' &&
									result !== null &&
									'next' in result
									? mockRunGenerator(
											result as Generator<
												unknown,
												unknown,
												unknown
											>
										)
									: result;
							};
						}
					);
					return registered;
				}
			),
		};
	},
	{ virtual: true }
);

jest.mock( '../legacy-events', () => ( {
	triggerAddedToCartEvent: jest.fn(),
} ) );

/**
 * Lets every pending promise callback and zero-delay timer run.
 */
async function settle(): Promise< void > {
	for ( let turn = 0; turn < 5; turn++ ) {
		await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );
	}
}

/**
 * Dispatches the event the cart store listens to for cart changes made
 * elsewhere.
 *
 * @param type The `detail.type` naming where the change came from.
 */
function dispatchSyncRequired( type: string ): void {
	window.dispatchEvent(
		new CustomEvent( 'wc-blocks_store_sync_required', {
			detail: { type },
		} )
	);
}

describe( 'WooCommerce Cart Interactivity API Store module load', () => {
	const fetchMock = jest.fn(
		async () =>
			new Response(
				JSON.stringify( { items: [], totals: {}, errors: [] } ),
				{ headers: { Nonce: 'test-nonce-123' } }
			)
	);

	/**
	 * Counts the `GET` requests the store has made for the cart.
	 *
	 * @return The number of cart refresh requests so far.
	 */
	function cartRefreshCount(): number {
		return (
			fetchMock.mock.calls as unknown as [
				string,
				{ method?: string } | undefined,
			][]
		 ).filter(
			( [ url, init ] ) => url === CART_URL && init?.method === 'GET'
		).length;
	}

	beforeAll( async () => {
		global.fetch = fetchMock as unknown as typeof fetch;
		await import( '../cart' );
		await settle();
	} );

	it( 'refreshes the cart once when the module loads', () => {
		expect( cartRefreshCount() ).toBe( 1 );
		expect( mockState.cart ).toEqual( {
			items: [],
			totals: {},
			errors: [],
		} );
	} );

	it( 'does not refresh the cart for a sync event that came from the store itself', async () => {
		const before = cartRefreshCount();

		dispatchSyncRequired( 'from_iAPI' );
		await settle();

		expect( cartRefreshCount() ).toBe( before );
	} );

	it( 'refreshes the cart once for a sync event that came from the data store', async () => {
		const before = cartRefreshCount();

		dispatchSyncRequired( 'from_@wordpress/data' );
		await settle();

		expect( cartRefreshCount() ).toBe( before + 1 );
	} );
} );
