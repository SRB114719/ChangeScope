from .inventory import InventoryStore
from .models import CartItem, Order
from .pricing import calculate_order_total


class CheckoutService:
    """Coordinates stock reservation and order total computation."""

    def __init__(self, inventory: InventoryStore) -> None:
        self._inventory = inventory

    def place_order(
        self,
        order_id: str,
        items: list[CartItem],
        discount_rate: float = 0.0,
        tax_rate: float = 0.08,
    ) -> Order:
        for item in items:
            if not self._inventory.reserve(item.product.sku, item.quantity):
                raise ValueError(f"Insufficient stock for SKU {item.product.sku}")

        total = calculate_order_total(items, discount_rate=discount_rate, tax_rate=tax_rate)
        return Order(
            order_id=order_id,
            items=items,
            discount_rate=discount_rate,
            tax_rate=tax_rate,
            total=total,
        )
