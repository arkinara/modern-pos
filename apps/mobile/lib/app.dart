import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'features/auth/auth_controller.dart';
import 'features/auth/sign_in_screen.dart';
import 'routes/router.dart';
import 'theme/app_theme.dart';

class ModernPosApp extends ConsumerStatefulWidget {
  const ModernPosApp({super.key});

  @override
  ConsumerState<ModernPosApp> createState() => _ModernPosAppState();
}

class _ModernPosAppState extends ConsumerState<ModernPosApp> {
  late final _router = createAppRouter();

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);
    final theme = buildAppTheme();

    if (auth.isLoading && !auth.hasValue) {
      return MaterialApp(
        title: 'MingPOS',
        theme: theme,
        home: const _StartupScreen(),
      );
    }

    if (auth.value == null) {
      return MaterialApp(
        title: 'MingPOS',
        theme: theme,
        home: const SignInScreen(),
      );
    }

    return MaterialApp.router(
      title: 'MingPOS',
      theme: theme,
      routerConfig: _router,
    );
  }
}

class _StartupScreen extends StatelessWidget {
  const _StartupScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: PosColors.surface,
                shape: BoxShape.circle,
                border: Border.all(color: PosColors.border),
              ),
              child: ClipOval(
                child: Image.asset(
                  'assets/images/mingpos-logo.png',
                  fit: BoxFit.contain,
                  semanticLabel: 'MingPOS logo',
                ),
              ),
            ),
            const SizedBox(height: 20),
            const SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(
                strokeWidth: 2.5,
                color: PosColors.accent,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              'Restoring session',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                color: PosColors.muted,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
