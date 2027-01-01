# Sample Shop — ChangeScope Demonstration Repository

`sample_shop` is a small, self-contained Python e-commerce codebase included solely to demonstrate ChangeScope's end-to-end **scan → dependency graph → Git change impact → regression test recommendation** workflow.

## Package Structure

- `shop/models.py` — `Product`, `CartItem`, `Order` domain models
- `shop/pricing.py` — `apply_discount`, `calculate_tax`, `calculate_order_total`
- `shop/inventory.py` — `InventoryStore` stock ledger
- `shop/checkout.py` — `CheckoutService` (depends on `models`, `pricing`, `inventory`)
- `shop/reporting.py` — `format_receipt`, `checkout_and_format` (depends on `checkout`, `models`)
- `shop/audit.py` — `build_audit_record` (depends on `pricing`, `models` — intentionally has **no tests** to demonstrate ChangeScope's unmapped testing-gap detection)
- `tests/test_pricing.py`, `tests/test_checkout.py`, `tests/test_reporting.py` — pytest suite

## Reproducing the Demo Locally

Copy `examples/sample_shop` into a temporary working directory, initialise Git, create an initial commit, and apply a deliberate edit to `shop/pricing.py`:

```powershell
$demo = Join-Path $env:TEMP "changescope-sample-shop"
if (Test-Path $demo) { Remove-Item -Recurse -Force $demo }
Copy-Item -Recurse "examples\sample_shop" $demo
Set-Location $demo
git init -b main
git add .
git commit -m "initial sample shop"

# Introduce a deliberate change in apply_discount (e.g. cap max discount at 0.5)
(Get-Content shop\pricing.py) -replace 'min\(discount_rate, 1\.0\)', 'min(discount_rate, 0.5)' | Set-Content shop\pricing.py
```

Then open ChangeScope in your browser (`http://localhost:5173`), paste the `$demo` path into **Repository Explorer**, and run:

1. **Scan Repository**
2. **Generate Dependency Graph**
3. **Analyze Git Changes** (leave Base Ref blank to compare working tree against `HEAD`)
4. **Recommend Tests**

You will observe:
- **Changed:** `shop.pricing` and `shop.pricing.apply_discount`
- **Direct dependants:** `shop.checkout` and `shop.audit`
- **Indirect dependants:** `shop.reporting` (via `shop.pricing -> shop.checkout -> shop.reporting`) plus functions/methods inside affected modules
- **Recommended Tests:** `test_apply_discount_reduces_amount` (**Directly relevant**), `test_checkout_reserves_inventory_and_computes_total`, `test_checkout_rejects_insufficient_stock`, `test_checkout_and_format_renders_receipt`, etc.
- **Unmapped Testing Gap:** `shop.audit` and `shop.audit.build_audit_record` flagged as affected components with no discovered test mapping.
