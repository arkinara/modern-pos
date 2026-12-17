import '../../core/formatting/money.dart';

/// One selected option on a cart line (e.g. Pilihan Mie: Mie Telor +Rp 2.000).
class SelectedCartOption {
  const SelectedCartOption({
    required this.optionId,
    required this.groupName,
    required this.optionName,
    required this.priceDeltaMinor,
  });

  final String optionId;
  final String groupName;
  final String optionName;
  final int priceDeltaMinor;
}

/// One unsent cart line. The line keeps the price observed when it was added;
/// the server remains authoritative for the final quote in #12.
class CartLine {
  const CartLine({
    required this.menuId,
    required this.variantId,
    required this.itemName,
    required this.variantName,
    required this.unitPriceMinor,
    required this.quantity,
    required this.currency,
    required this.currencyExponent,
    this.selectedOptions = const [],
  });

  static const maxQuantity = 999;

  final String menuId;
  final String variantId;
  final String itemName;
  final String variantName;
  final int unitPriceMinor;
  final int quantity;
  final String currency;
  final int currencyExponent;
  final List<SelectedCartOption> selectedOptions;

  int get subtotalMinor => unitPriceMinor * quantity;

  MoneyFormat get money =>
      MoneyFormat(currency: currency, currencyExponent: currencyExponent);

  CartLine copyWith({int? quantity}) {
    return CartLine(
      menuId: menuId,
      variantId: variantId,
      itemName: itemName,
      variantName: variantName,
      unitPriceMinor: unitPriceMinor,
      quantity: quantity ?? this.quantity,
      currency: currency,
      currencyExponent: currencyExponent,
      selectedOptions: selectedOptions,
    );
  }

  String get key => '$menuId::$variantId';
}
