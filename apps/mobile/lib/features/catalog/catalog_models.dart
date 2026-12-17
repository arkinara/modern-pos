import 'package:modern_pos_api_client/api.dart';

import '../../core/formatting/money.dart';

/// One selectable option inside a reusable option group (e.g. Misoa +Rp 0).
class CatalogOption {
  const CatalogOption({
    required this.id,
    required this.name,
    required this.priceDeltaMinor,
    this.active = true,
  });

  final String id;
  final String name;
  final int priceDeltaMinor;
  final bool active;

  static CatalogOption? fromJson(dynamic raw) {
    if (raw is! Map) {
      return null;
    }
    final id = raw['id']?.toString();
    final name = raw['name']?.toString();
    if (id == null || name == null) {
      return null;
    }
    final price = raw['priceDeltaMinor'];
    return CatalogOption(
      id: id,
      name: name,
      priceDeltaMinor: price is num ? price.toInt() : 0,
      active: raw['active'] != false,
    );
  }
}

/// A reusable selection group attached to a menu (e.g. Pilihan Mie, Level Pedas).
class CatalogOptionGroup {
  const CatalogOptionGroup({
    required this.id,
    required this.name,
    required this.selectionType,
    required this.required,
    required this.options,
  });

  final String id;
  final String name;
  final String selectionType; // 'SINGLE' | 'MULTIPLE'
  final bool required;
  final List<CatalogOption> options;

  bool get isMultiple => selectionType == 'MULTIPLE';

  static CatalogOptionGroup? fromJson(dynamic raw) {
    if (raw is! Map) {
      return null;
    }
    final id = raw['id']?.toString();
    final name = raw['name']?.toString();
    if (id == null || name == null) {
      return null;
    }
    final rawOptions = raw['options'];
    final options = rawOptions is List
        ? rawOptions
              .map(CatalogOption.fromJson)
              .whereType<CatalogOption>()
              .where((o) => o.active)
              .toList(growable: false)
        : const <CatalogOption>[];
    if (options.isEmpty) {
      return null;
    }
    return CatalogOptionGroup(
      id: id,
      name: name,
      selectionType: raw['selectionType']?.toString() == 'MULTIPLE'
          ? 'MULTIPLE'
          : 'SINGLE',
      required: raw['required'] == true,
      options: options,
    );
  }
}

/// Immutable catalog read model for the cashier screen.
class CatalogSnapshot {
  const CatalogSnapshot({
    required this.categories,
    required this.menus,
    required this.currency,
    required this.currencyExponent,
    this.optionGroupsByMenuId = const {},
    this.fetchedAt,
    this.fromCache = false,
  });

  final List<Category> categories;
  final List<Menu> menus;
  final String currency;
  final int currencyExponent;
  final Map<String, List<CatalogOptionGroup>> optionGroupsByMenuId;

  /// When the snapshot was read from the API. `null` means this snapshot was
  /// never persisted (for example a unit-test fixture).
  final DateTime? fetchedAt;

  /// True when the snapshot came from the encrypted device cache because the
  /// API was unreachable.
  final bool fromCache;

  MoneyFormat get money =>
      MoneyFormat(currency: currency, currencyExponent: currencyExponent);

  CatalogSnapshot copyWith({
    List<Category>? categories,
    List<Menu>? menus,
    String? currency,
    int? currencyExponent,
    Map<String, List<CatalogOptionGroup>>? optionGroupsByMenuId,
    DateTime? fetchedAt,
    bool? fromCache,
  }) {
    return CatalogSnapshot(
      categories: categories ?? this.categories,
      menus: menus ?? this.menus,
      currency: currency ?? this.currency,
      currencyExponent: currencyExponent ?? this.currencyExponent,
      optionGroupsByMenuId: optionGroupsByMenuId ?? this.optionGroupsByMenuId,
      fetchedAt: fetchedAt ?? this.fetchedAt,
      fromCache: fromCache ?? this.fromCache,
    );
  }

  List<CatalogOptionGroup> optionGroupsFor(String menuId) {
    return optionGroupsByMenuId[menuId] ?? const [];
  }

  Menu? menuById(String menuId) {
    for (final menu in menus) {
      if (menu.id == menuId) {
        return menu;
      }
    }
    return null;
  }

  Variant? variantById(String menuId, String variantId) {
    final menu = menuById(menuId);
    if (menu == null) {
      return null;
    }
    for (final variant in menu.variants) {
      if (variant.id == variantId) {
        return variant;
      }
    }
    return null;
  }
}

/// A variant is selectable when it is enabled and not advisably out of stock.
/// `availableUnits == null` means UNTRACKED and therefore available.
bool variantIsSelectable(Variant variant) {
  if (!variant.enabled) {
    return false;
  }
  final units = variant.availableUnits;
  return units == null || units > 0;
}

String? variantUnavailableReason(Variant variant) {
  if (!variant.enabled) {
    return 'Unavailable';
  }
  final units = variant.availableUnits;
  if (units != null && units <= 0) {
    return 'Out of stock';
  }
  return null;
}

/// Menu-level availability is advisory only. Finalization in #12 remains
/// authoritative and may reject a line that this read model shows as available.
String? menuUnavailableReason(Menu menu) {
  if (menu.archived) {
    return 'Archived';
  }
  if (menu.variants.isEmpty) {
    return 'No variants';
  }
  if (menu.variants.every((variant) => !variant.enabled)) {
    return 'Unavailable';
  }
  if (menu.variants.every(
    (variant) => variant.availableUnits != null && variant.availableUnits! <= 0,
  )) {
    return 'Out of stock';
  }
  return null;
}

bool menuHasSelectableVariant(Menu menu) {
  return menu.variants.any(variantIsSelectable);
}

/// The lowest price among selectable variants, falling back to all variants.
int menuDisplayPriceMinor(Menu menu) {
  final prices = menu.variants
      .where(variantIsSelectable)
      .map((variant) => variant.priceMinor)
      .toList();
  if (prices.isNotEmpty) {
    prices.sort();
    return prices.first;
  }
  final all = menu.variants.map((variant) => variant.priceMinor).toList()
    ..sort();
  return all.isEmpty ? 0 : all.first;
}

/// Why a cart line can no longer be sold from the latest catalog read.
/// Lines are deliberately kept and marked instead of being deleted.
String? cartLineUnavailableReason(
  CatalogSnapshot? snapshot, {
  required String menuId,
  required String variantId,
}) {
  if (snapshot == null) {
    return null;
  }
  final menu = snapshot.menuById(menuId);
  if (menu == null) {
    return 'Item is no longer available';
  }
  if (menu.archived) {
    return 'Item archived';
  }
  final variant = snapshot.variantById(menuId, variantId);
  if (variant == null) {
    return 'Variant is no longer available';
  }
  return variantUnavailableReason(variant);
}
