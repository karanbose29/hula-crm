# Product types

Every deal has a "Product type" field: a pick-list that allows more than one choice (for
example T-shirts and Dresses going to the same vendor). It shows on the add-deal form and on
the deal page. The board card shows the first one with its icon, next to the amount and the
country flag, and "+N" when there are more. "Multiple" is for large groups that buy across
several categories, and "Not a product deal" is for investors, consultants and similar contacts.

A buyer deal outside the Course pipelines with no product type shows an amber
"Product type unknown" flag on its card until someone picks one.

The list and icons live in `src/constants/productTypes.ts`. Adding a type there and running the
setup again adds it to the pick-list.

## Setup on the server (as root)

Each run changes production data, so each waits for Karan's yes.

1. Create or update the field. An older free-text value is converted by keyword, or to Other:
   `/opt/hula-crm/app/hula/deploy/crm/dc --profile ops run --rm tools node dist/setup-product-types.mjs`
2. See how many deals the keyword guess would fill (counts only, nothing written):
   `... node dist/setup-product-types.mjs --guess`
3. Write the guesses: `... node dist/setup-product-types.mjs --guess --apply`

The guess reads deal titles and labels of buyer deals outside the Course pipelines, and only
fills deals that have no product type yet. The rest are set by hand on each deal, or in bulk from
a CSV that Karan fills in.
