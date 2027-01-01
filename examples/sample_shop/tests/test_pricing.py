from shop.models import CartItem, Product
from shop.pricing import apply_discount, calculate_order_total, calculate_tax


def test_apply_discount_reduces_amount() -> None:
    assert apply_discount(100.0, 0.15) == 85.0


def test_calculate_tax_rounds_to_cents() -> None:
    assert calculate_tax(85.0, 0.08) == 6.8


def test_calculate_order_total_combines_discount_and_tax() -> None:
    item = CartItem(Product("SKU-1", "Keyboard", 50.0), quantity=2)
    assert calculate_order_total([item], discount_rate=0.1, tax_rate=0.1) == 99.0
