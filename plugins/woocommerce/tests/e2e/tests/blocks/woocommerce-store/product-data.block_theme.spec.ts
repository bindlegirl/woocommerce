/**
 * External dependencies
 */
import { test as base, expect, wpCLI } from '@woocommerce/e2e-utils';
import type { Page } from '@playwright/test';

/**
 * Internal dependencies
 */
import AddToCartWithOptionsPage from '../add-to-cart-with-options/add-to-cart-with-options.page';
import ProductCollectionPage from '../product-collection/product-collection.page';

/**
 * Activation slug of the helper plugin
 * (`test-plugins/blocks/woocommerce-store-module.php`) that puts the
 * `@woocommerce/stores/woocommerce` script module on frontend pages.
 */
const STORE_MODULE_PLUGIN = 'woocommerce-blocks-test-woocommerce-store-module';

const test = base.extend< {
	pageObject: ProductCollectionPage;
	addToCartWithOptionsPage: AddToCartWithOptionsPage;
} >( {
	pageObject: async ( { page, admin, editor }, use ) => {
		await use( new ProductCollectionPage( { page, admin, editor } ) );
	},
	addToCartWithOptionsPage: async ( { page, admin, editor }, use ) => {
		await use( new AddToCartWithOptionsPage( { page, admin, editor } ) );
	},
} );

type StoreEntries = Record< string, unknown >;

/**
 * Reads, from the page's client state, the `products` and `productVariations`
 * maps of the `woocommerce` and `woocommerce/products` stores, as plain JSON.
 */
const readProductData = ( page: Page ) =>
	page.evaluate( async () => {
		const { store } = await import( '@wordpress/interactivity' );
		const lock =
			'I acknowledge that using a private store means my plugin will inevitably break on the next store release.';
		const plain = ( value: unknown ) =>
			JSON.parse( JSON.stringify( value ?? null ) );
		const woocommerce = store( 'woocommerce', {}, { lock } ).state as {
			products?: StoreEntries;
			productVariations?: StoreEntries;
		};
		const productsStore = store( 'woocommerce/products', {}, { lock } )
			.state as {
			products?: StoreEntries;
			productVariations?: StoreEntries;
		};
		return {
			woocommerce: {
				products: plain( woocommerce.products ),
				productVariations: plain( woocommerce.productVariations ),
			},
			productsStore: {
				products: plain( productsStore.products ),
				productVariations: plain( productsStore.productVariations ),
			},
		};
	} );

const getProductId = async ( name: string ) => {
	const output = await wpCLI(
		`post list --post_type=product --field=ID --name="${ name }" --format=ids`
	);
	return Number( output.stdout.match( /\d+/g )?.pop() );
};

test.describe( 'Product data in the woocommerce store', () => {
	test( 'a variable product page holds the product and its variations in woocommerce client state, equal to woocommerce/products', async ( {
		page,
		editor,
		addToCartWithOptionsPage,
	} ) => {
		await addToCartWithOptionsPage.updateSingleProductTemplate();
		await editor.saveSiteEditorEntities( {
			isOnlyCurrentEntityDirty: true,
		} );

		const hoodieId = await getProductId( 'Hoodie' );
		const variations = await wpCLI(
			`post list --post_type=product_variation --post_parent=${ hoodieId } --field=ID --format=ids`
		);
		const variationIds = (
			variations.stdout.trim().split( '\n' ).pop() ?? ''
		)
			.split( ' ' )
			.map( Number );
		expect( variationIds.length ).toBeGreaterThan( 1 );

		await page.goto( '/product/hoodie/' );
		await expect(
			page.getByRole( 'button', { name: 'Add to cart' } ).first()
		).toBeVisible();

		const data = await readProductData( page );

		expect( data.productsStore.products?.[ hoodieId ] ).toBeTruthy();
		expect( data.woocommerce.products?.[ hoodieId ] ).toEqual(
			data.productsStore.products?.[ hoodieId ]
		);
		for ( const variationId of variationIds ) {
			expect(
				data.productsStore.productVariations?.[ variationId ]
			).toBeTruthy();
			expect(
				data.woocommerce.productVariations?.[ variationId ]
			).toEqual( data.productsStore.productVariations?.[ variationId ] );
		}
	} );

	test( 'products first rendered on page 2 of a Product Collection reach both stores after client-side navigation', async ( {
		page,
		pageObject,
	} ) => {
		await pageObject.createNewPostAndInsertBlock();
		await pageObject.publishAndGoToFrontend();

		await page.getByRole( 'link', { name: 'Next Page' } ).click();
		await expect( page ).toHaveURL( /query-\d+-page=2/ );

		const productIds = await page
			.locator( '.wc-block-product-template .wc-block-product' )
			.evaluateAll( ( items ) =>
				items.map( ( item ) =>
					Number( /\bpost-(\d+)\b/.exec( item.className )?.[ 1 ] )
				)
			);
		expect( productIds.length ).toBeGreaterThan( 0 );

		await expect
			.poll( async () => {
				const data = await readProductData( page );
				return productIds.every(
					( id ) => !! data.productsStore.products?.[ id ]
				);
			} )
			.toBe( true );

		const data = await readProductData( page );
		for ( const id of productIds ) {
			expect( data.productsStore.products?.[ id ] ).toBeTruthy();
			expect( data.woocommerce.products?.[ id ] ).toEqual(
				data.productsStore.products?.[ id ]
			);
		}
	} );

	test.describe( 'with the @woocommerce/stores/woocommerce module on the page', () => {
		test.beforeEach( async ( { requestUtils } ) => {
			await requestUtils.activatePlugin( STORE_MODULE_PLUGIN );
		} );

		test( 'reads as empty objects on a page where no loader ran', async ( {
			page,
		} ) => {
			await page.goto( '/sample-page/' );

			await expect
				.poll( async () => await readProductData( page ) )
				.toMatchObject( {
					woocommerce: { products: {}, productVariations: {} },
				} );
		} );

		test( 'leaves the data the loaders seeded as hydrated', async ( {
			page,
			editor,
			addToCartWithOptionsPage,
		} ) => {
			await addToCartWithOptionsPage.updateSingleProductTemplate();
			await editor.saveSiteEditorEntities( {
				isOnlyCurrentEntityDirty: true,
			} );
			const hoodieId = await getProductId( 'Hoodie' );

			await page.goto( '/product/hoodie/' );
			await expect(
				page.getByRole( 'button', { name: 'Add to cart' } ).first()
			).toBeVisible();

			const data = await readProductData( page );

			expect( data.productsStore.products?.[ hoodieId ] ).toBeTruthy();
			expect( data.woocommerce.products ).toEqual(
				data.productsStore.products
			);
			expect( data.woocommerce.productVariations ).toEqual(
				data.productsStore.productVariations
			);
			expect(
				Object.keys( data.woocommerce.productVariations ?? {} ).length
			).toBeGreaterThan( 0 );
		} );
	} );
} );
