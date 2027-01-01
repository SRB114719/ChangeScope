from .models import Order
from .pricing import apply_discount


def build_audit_record(order: Order) -> dict[str, object]:
    """Build a structured audit entry for compliance logging (intentionally untested for demo)."""
    raw_subtotal = sum(item.line_total() for item in order.items)
    net_subtotal = apply_discount(raw_subtotal, order.discount_rate)
    return {
        "order_id": order.order_id,
        "items": order.item_count(),
        "net_subtotal": net_subtotal,
        "total": order.total,
    }
