import 'package:flutter/material.dart';

/// Mirrors the root design-tokens.json palette for the Android cashier shell.
abstract final class PosColors {
  static const canvas = Color(0xFFF5F3EF);
  static const surface = Color(0xFFFFFFFF);
  static const surfaceMuted = Color(0xFFECE9E3);
  static const surfaceTint = Color(0xFFFAF9F6);
  static const text = Color(0xFF242925);
  static const muted = Color(0xFF64685F);
  static const border = Color(0xFFDDDCD4);
  static const controlBorder = Color(0xFF8A8C80);
  static const accent = Color(0xFFA74327);
  static const accentHover = Color(0xFF87341D);
  static const accentSoft = Color(0xFFF7E8DE);
  static const danger = Color(0xFFA12D32);
  static const dangerSoft = Color(0xFFFAE9E8);
  static const warning = Color(0xFF805510);
  static const warningSoft = Color(0xFFFBF0D9);
  static const success = Color(0xFF386044);
  static const successSoft = Color(0xFFEAF0E7);
  static const ink = Color(0xFF232E29);
  static const inkDeep = Color(0xFF1A231F);
  static const inkMuted = Color(0xFFB7C1B9);
  static const navSelected = Color(0xFFF4D9B9);
  static const navSelectedText = Color(0xFF302B22);
}

/// Shared motion tokens for calm, responsive POS interactions.
abstract final class PosMotion {
  static const fast = Duration(milliseconds: 140);
  static const standard = Duration(milliseconds: 220);
  static const emphasized = Duration(milliseconds: 300);
  static const curve = Curves.easeOutCubic;
}

ThemeData buildAppTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: PosColors.accent,
    brightness: Brightness.light,
    surface: PosColors.surface,
  ).copyWith(
    primary: PosColors.accent,
    onPrimary: PosColors.surface,
    primaryContainer: PosColors.accentSoft,
    onPrimaryContainer: PosColors.accentHover,
    secondary: PosColors.ink,
    onSecondary: PosColors.surface,
    surface: PosColors.surface,
    onSurface: PosColors.text,
    onSurfaceVariant: PosColors.muted,
    outline: PosColors.controlBorder,
    outlineVariant: PosColors.border,
    error: PosColors.danger,
    onError: PosColors.surface,
  );

  final radiusControl = BorderRadius.circular(12);
  final radiusCard = BorderRadius.circular(14);

  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: PosColors.canvas,
    visualDensity: VisualDensity.standard,
    textTheme: const TextTheme(
      headlineMedium: TextStyle(
        color: PosColors.text,
        fontSize: 28,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.5,
        height: 1.2,
      ),
      headlineSmall: TextStyle(
        color: PosColors.text,
        fontSize: 22,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.3,
        fontFeatures: [FontFeature.tabularFigures()],
      ),
      titleLarge: TextStyle(
        color: PosColors.text,
        fontSize: 19,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
      ),
      titleMedium: TextStyle(
        color: PosColors.text,
        fontSize: 16,
        fontWeight: FontWeight.w600,
      ),
      titleSmall: TextStyle(
        color: PosColors.text,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
      bodyLarge: TextStyle(
        color: PosColors.text,
        fontSize: 16,
        height: 1.45,
      ),
      bodyMedium: TextStyle(
        color: PosColors.text,
        fontSize: 15,
        height: 1.5,
      ),
      bodySmall: TextStyle(
        color: PosColors.muted,
        fontSize: 13,
        height: 1.4,
      ),
      labelLarge: TextStyle(
        color: PosColors.text,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: PosColors.ink,
      foregroundColor: PosColors.surface,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(
        color: PosColors.surface,
        fontSize: 19,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
      ),
    ),
    cardTheme: CardThemeData(
      color: PosColors.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(
        borderRadius: radiusCard,
        side: const BorderSide(color: PosColors.border),
      ),
    ),
    dividerTheme: const DividerThemeData(
      color: PosColors.border,
      thickness: 1,
      space: 1,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: PosColors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: radiusControl,
        borderSide: const BorderSide(color: PosColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: radiusControl,
        borderSide: const BorderSide(color: PosColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: radiusControl,
        borderSide: const BorderSide(color: PosColors.accent, width: 2),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: radiusControl,
        borderSide: const BorderSide(color: PosColors.danger),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: radiusControl,
        borderSide: const BorderSide(color: PosColors.danger, width: 2),
      ),
      labelStyle: const TextStyle(color: PosColors.muted),
      hintStyle: const TextStyle(color: PosColors.muted),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 50),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        backgroundColor: PosColors.accent,
        foregroundColor: PosColors.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: radiusControl),
        textStyle: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.1,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        foregroundColor: PosColors.text,
        side: const BorderSide(color: PosColors.border),
        shape: RoundedRectangleBorder(borderRadius: radiusControl),
        textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: const Size(48, 48),
        foregroundColor: PosColors.accent,
        shape: RoundedRectangleBorder(borderRadius: radiusControl),
        textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: PosColors.surface,
      selectedColor: PosColors.accentSoft,
      side: const BorderSide(color: PosColors.border),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      labelStyle: const TextStyle(
        color: PosColors.text,
        fontSize: 13,
        fontWeight: FontWeight.w500,
      ),
      secondaryLabelStyle: const TextStyle(
        color: PosColors.accent,
        fontSize: 13,
        fontWeight: FontWeight.w600,
      ),
      checkmarkColor: PosColors.accent,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: PosColors.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      height: 70,
      indicatorColor: PosColors.accentSoft,
      iconTheme: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return const IconThemeData(color: PosColors.accent, size: 24);
        }
        return const IconThemeData(color: PosColors.muted, size: 23);
      }),
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return const TextStyle(
            color: PosColors.accent,
            fontSize: 12,
            fontWeight: FontWeight.w600,
          );
        }
        return const TextStyle(
          color: PosColors.muted,
          fontSize: 12,
          fontWeight: FontWeight.w500,
        );
      }),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: PosColors.ink,
      contentTextStyle: const TextStyle(color: PosColors.surface, fontSize: 14),
      shape: RoundedRectangleBorder(borderRadius: radiusControl),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: PosColors.surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.iOS: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.windows: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.linux: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.macOS: FadeForwardsPageTransitionsBuilder(),
      },
    ),
  );
}
