from .checkout import CheckoutService
from .models import CartItem, Order


def format_receipt(order: Order) -> str:
    """Render a plain-text receipt summary for a completed order."""
    lines = [f"Order {order.order_id} ({order.item_count()} items)"]
    for item in order.items:
        lines.append(f"- {item.product.name} x{item.quantity}: ${item.line_total():.2f}")
    lines.append(f"Total: ${order.total:.2f}")
    return "\n".join(lines)


def checkout_and_format(
    service: CheckoutService,
    order_id: str,
    items: list[CartItem],
    discount_rate: float = 0.0,
) -> str:
    """Execute checkout and immediately format a customer receipt."""
    order = service.place_order(order_id=order_id, items=items, discount_rate=discount_rate)
    return format_receipt(order)
