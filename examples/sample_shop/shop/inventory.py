class InventoryStore:
    """Minimal in-memory stock ledger."""

    def __init__(self, initial_stock: dict[str, int] | None = None) -> None:
        self._stock: dict[str, int] = dict(initial_stock or {})

    def available(self, sku: str) -> int:
        return self._stock.get(sku, 0)

    def reserve(self, sku: str, quantity: int) -> bool:
        if quantity <= 0 or self.available(sku) < quantity:
            return False
        self._stock[sku] = self.available(sku) - quantity
        return True
