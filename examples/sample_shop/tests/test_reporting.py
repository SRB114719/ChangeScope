from shop.checkout import CheckoutService
from shop.inventory import InventoryStore
from shop.models import CartItem, Product
from shop.reporting import checkout_and_format


def test_checkout_and_format_renders_receipt() -> None:
    store = InventoryStore({"SKU-2": 4})
    service = CheckoutService(store)
    item = CartItem(Product("SKU-2", "Monitor", 200.0), quantity=1)

    receipt = checkout_and_format(service, "ORD-200", [item], discount_rate=0.0)

    assert "Order ORD-200 (1 items)" in receipt
    assert "Total: $216.00" in receipt
