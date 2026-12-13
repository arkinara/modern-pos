import 'package:flutter/material.dart';

import 'app_theme.dart';

/// Subtle fade + slight vertical slide entrance that respects reduced motion.
class PosFadeSlideIn extends StatelessWidget {
  const PosFadeSlideIn({
    required this.child,
    this.duration = PosMotion.standard,
    this.offsetY = 10,
    super.key,
  });

  final Widget child;
  final Duration duration;
  final double offsetY;

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) {
      return child;
    }

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: duration,
      curve: PosMotion.curve,
      child: child,
      builder: (context, value, content) {
        return Opacity(
          opacity: value,
          child: Transform.translate(
            offset: Offset(0, (1 - value) * offsetY),
            child: content,
          ),
        );
      },
    );
  }
}

/// Smooth cross-fade with gentle subtle lift for state & title transitions.
class PosAnimatedSwitcher extends StatelessWidget {
  const PosAnimatedSwitcher({
    required this.child,
    this.duration = PosMotion.standard,
    super.key,
  });

  final Widget child;
  final Duration duration;

  @override
  Widget build(BuildContext context) {
    final effectiveDuration = MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : duration;

    return AnimatedSwitcher(
      duration: effectiveDuration,
      switchInCurve: PosMotion.curve,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (widget, animation) {
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0, 0.03),
              end: Offset.zero,
            ).animate(animation),
            child: widget,
          ),
        );
      },
      child: child,
    );
  }
}
