from .models import CartItem


def apply_discount(amount: float, discount_rate: float) -> float:
    """Apply a fractional discount rate (0.0 to 1.0) to a monetary amount."""
    clamped = max(0.0, min(discount_rate, 1.0))
    return round(amount * (1.0 - clamped), 2)


def calculate_tax(amount: float, tax_rate: float) -> float:
    """Calculate sales tax on a discounted subtotal."""
    return round(amount * max(0.0, tax_rate), 2)


def calculate_order_total(
    items: list[CartItem],
    discount_rate: float = 0.0,
    tax_rate: float = 0.08,
) -> float:
    """Compute final order total after discount and sales tax."""
    subtotal = sum(item.line_total() for item in items)
    discounted = apply_discount(subtotal, discount_rate)
    tax = calculate_tax(discounted, tax_rate)
    return round(discounted + tax, 2)
