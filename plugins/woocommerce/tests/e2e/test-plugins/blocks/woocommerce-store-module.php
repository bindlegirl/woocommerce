<?php
/**
 * Plugin Name: WooCommerce Blocks Test WooCommerce Store Module
 * Description: Puts the @woocommerce/stores/woocommerce script module on frontend pages.
 * Plugin URI: https://github.com/woocommerce/woocommerce
 * Author: WooCommerce
 *
 * @package woocommerce-blocks-test-woocommerce-store-module
 */

declare(strict_types=1);

/**
 * No block enqueues the @woocommerce/stores/woocommerce module by itself, so a
 * test that needs it evaluated on a page activates this plugin by its WordPress
 * slug, "woocommerce-blocks-test-woocommerce-store-module" (the @package value
 * above). WordPress prints an enqueued script module as a module script and
 * leaves it out of the import map, so a test reads the store through
 * `import( '@wordpress/interactivity' )` rather than importing the module id.
 */
add_action(
	'wp_enqueue_scripts',
	function () {
		wp_enqueue_script_module( '@woocommerce/stores/woocommerce' );
	}
);
