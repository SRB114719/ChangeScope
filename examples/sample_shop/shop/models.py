from dataclasses import dataclass, field


@dataclass(frozen=True)
class Product:
    sku: str
    name: str
    unit_price: float


@dataclass(frozen=True)
class CartItem:
    product: Product
    quantity: int

    def line_total(self) -> float:
        return round(self.product.unit_price * self.quantity, 2)


@dataclass
class Order:
    order_id: str
    items: list[CartItem] = field(default_factory=list)
    discount_rate: float = 0.0
    tax_rate: float = 0.08
    total: float = 0.0

    def item_count(self) -> int:
        return sum(item.quantity for item in self.items)
