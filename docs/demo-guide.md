# ChangeScope Reproducible Demonstration Guide

This guide walks through the complete **scan → dependency graph → Git change impact → regression test recommendation** workflow using the self-contained [`examples/sample_shop`](../examples/sample_shop/) Python repository.

## 1. Prepare the Independent Sample Repository

Copy `examples/sample_shop` into a temporary directory outside ChangeScope, initialise Git, create a baseline commit, and introduce a deliberate change in `shop/pricing.py`.

### Windows (PowerShell)

```powershell
$demo = Join-Path $env:TEMP "changescope-sample-shop"
if (Test-Path $demo) { Remove-Item -Recurse -Force $demo }
Copy-Item -Recurse "examples\sample_shop" $demo
Set-Location $demo
git init -b main
git add -A
git commit -m "initial sample shop"

# Deliberately cap max discount in shop/pricing.py::apply_discount
(Get-Content shop\pricing.py) -replace 'min\(discount_rate, 1\.0\)', 'min(discount_rate, 0.5)' | Set-Content shop\pricing.py
Write-Output "Demo repository ready at: $demo"
```

### macOS / Linux (Bash)

```bash
DEMO_DIR="/tmp/changescope-sample-shop"
rm -rf "$DEMO_DIR"
cp -R examples/sample_shop "$DEMO_DIR"
cd "$DEMO_DIR"
git init -b main
git add -A
git commit -m "initial sample shop"

sed -i.bak 's/min(discount_rate, 1\.0)/min(discount_rate, 0.5)/' shop/pricing.py
rm -f shop/pricing.py.bak
echo "Demo repository ready at: $DEMO_DIR"
```

## 2. Start ChangeScope

In two separate terminals from the ChangeScope root:

- **Backend:**
  ```powershell
  cd backend
  .\.venv\Scripts\Activate.ps1
  uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
  ```
- **Frontend:**
  ```powershell
  cd frontend
  npm run dev
  ```

Open `http://localhost:5173`.

## 3. Run the Full Workflow

1. **Scan Repository:** Paste the `$demo` (or `$DEMO_DIR`) path into **Repository Explorer** and click **Scan Repository**.
   - Discovers `10` Python files across the `shop` package and `tests/` suite.
2. **Generate Dependency Graph:** Click **Generate Dependency Graph**.
   - Renders `34` nodes (`Module`, `Class`, `Function`, `Method`) and `47` directed edges (`IMPORTS`, `DEFINES`, `CONTAINS`) laid out deterministically via Dagre.
   - Try searching (`pricing`), toggling node-type filters, selecting a node, and toggling **Focus** mode to isolate its immediate neighbourhood.
3. **Analyze Git Changes:** Leave **Base ref** blank (working tree vs `HEAD`) and click **Analyze Git Changes**.
   - Highlights `shop.pricing` and `shop.pricing.apply_discount` as **Changed**.
   - Highlights `shop.checkout` and `shop.audit` as **Direct** dependants.
   - Highlights `shop.reporting` (via `shop.pricing → shop.checkout → shop.reporting`) and contained functions/methods as **Indirect** dependants.
   - Click `shop.reporting` on the canvas or in the explorer to inspect the preserved dependency path in the right-hand **Context & Analysis** panel.
4. **Recommend Tests:** Click **Recommend Tests**.
   - Recommends `test_apply_discount_reduces_amount` as **Directly relevant** (explicit symbol-level reference to changed function `apply_discount`).
   - Recommends `test_checkout_reserves_inventory_and_computes_total`, `test_checkout_rejects_insufficient_stock`, `test_calculate_tax_rounds_to_cents`, `test_calculate_order_total_combines_discount_and_tax`, and `test_checkout_and_format_renders_receipt` as **Related**.
   - Flags `shop.audit` and `shop.audit.build_audit_record` under **Unmapped Components** (testing gap — no discovered test references or imports `shop.audit`).
   - Click any recommended test to inspect its source file, line number, recommendation evidence, and clickable associated components.
