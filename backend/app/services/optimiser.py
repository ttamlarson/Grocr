def optimise(items, store_penalty=0.0):
    retailers = ["Woolworths", "Coles", "Aldi"]
    retailers.extend(
        retailer
        for item in items
        for retailer in item.get("prices", {})
        if retailer not in retailers
    )
    totals = {retailer: 0.0 for retailer in retailers}
    coverage = {retailer: True for retailer in retailers}
    chosen = []
    stores = set()

    for item in items:
        prices = item.get("prices", {})
        quantity = item.get("quantity", 1)
        for retailer in retailers:
            price = prices.get(retailer)
            if price is None:
                coverage[retailer] = False
            else:
                totals[retailer] += price * quantity

        available = [
            (price, retailer)
            for retailer, price in prices.items()
            if price is not None
        ]
        if available:
            price, retailer = min(available)
            totals.setdefault(retailer, 0.0)
            totals["split"] = totals.get("split", 0.0) + price * quantity
            stores.add(retailer)
            chosen.append({
                "product_id": item.get("product_id"),
                "retailer": retailer,
                "unit_price": price,
                "quantity": quantity,
            })
        else:
            chosen.append({
                "product_id": item.get("product_id"),
                "retailer": None,
                "unit_price": None,
                "quantity": quantity,
            })

    penalty = max(0, len(stores) - 1) * max(0, store_penalty)
    totals["split"] = totals.get("split", 0.0) + penalty
    result = {key: round(value, 2) for key, value in totals.items()}
    for retailer in retailers:
        if items and not coverage[retailer]:
            result[retailer] = None

    return {
        "totals": result,
        "store_count": len(stores),
        "store_penalty": round(penalty, 2),
        "choices": chosen,
        "unpriced_items": sum(1 for row in chosen if row["retailer"] is None),
        "partial_split": any(row["retailer"] is None for row in chosen),
    }
