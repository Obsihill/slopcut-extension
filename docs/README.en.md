# SlopCut (딸깍컷)

Hide products from sellers you choose on Unity Asset Store, BOOTH, CGTrader, Fab and TurboSquid.
Click the small button beside a seller name; matching product cards dissolve into dark dust and the remaining cards move into place without reloading the listing.

The extension name is localized to 딸깍컷 in Korean and SlopCut otherwise. From 1.9.0, buttons, settings and messages follow the browser language in English, Japanese or Korean.

Supported features: seller blocking, cross-tab updates, site-specific pause controls, list filtering, manual seller entry, unblocking, local JSON backup/merge, and light/dark/system appearance.
The extension does not classify content as AI-generated and does not submit reports or blocks to marketplace accounts.
A block on the main seller of a product detail page returns to the previous page after the effect, or the marketplace home if there is no previous page.

[Install from Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/bggbknekgpfjabnipaogajdlemaijdoj).

For a development install, open `chrome://extensions` or `edge://extensions`, enable Developer mode, and load the repository's `extension/` folder. Refresh already-open marketplace tabs. No runtime dependencies or build step are required.
Back up your list before switching from an unpacked install to a store install.

See the [main README](../README.md), [privacy policy](privacy.html), and [submission materials](store/SUBMISSION.md).

BOOTH search results have supported backfill since 1.7.0. Version 1.8.0 also fills gaps on Unity Asset Store, CGTrader and TurboSquid, and loads the next batch on Fab. Results can be shorter when a site blocks seller lookups or has no more products.
Published by SlopCut under the [MIT license](../LICENSE).
