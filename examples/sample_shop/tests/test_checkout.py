import pytest

from shop.checkout import CheckoutService
from shop.inventory import InventoryStore
from shop.models import CartItem, Product


def test_checkout_reserves_inventory_and_computes_total() -> None:
    store = InventoryStore({"SKU-1": 5})
    service = CheckoutService(store)
    item = CartItem(Product("SKU-1", "Mouse", 25.0), quantity=2)

    order = service.place_order("ORD-100", [item], discount_rate=0.1, tax_rate=0.08)

    assert order.total == 48.6
    assert store.available("SKU-1") == 3


def test_checkout_rejects_insufficient_stock() -> None:
    store = InventoryStore({"SKU-1": 1})
    service = CheckoutService(store)
    item = CartItem(Product("SKU-1", "Mouse", 25.0), quantity=2)

    with pytest.raises(ValueError):
        service.place_order("ORD-101", [item])
