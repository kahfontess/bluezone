import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:bluezone_citizen/app.dart';
import 'package:bluezone_citizen/domain.dart';

class TestService implements ParkingService {
  Completer<void>? login;
  Completer<LocalTicket>? pending;
  bool fail = false;
  int creates = 0;
  @override
  String newSubmissionId() => 'ticket-test-0001';
  @override
  Future<void> signIn() async {
    await login?.future;
  }

  @override
  Future<LocalTicket> createTicket(
    String submissionId,
    String plate,
    int hours,
  ) async {
    creates++;
    if (fail) {
      throw StateError('Falha de teste');
    }
    return pending == null
        ? const LocalTicket(
            id: 'test',
            plate: 'ABC1234',
            status: 'active',
            hours: 1,
            createdAt: 1000,
            expiresAt: 3601000,
            serverNow: 1000,
          )
        : pending!.future;
  }

  @override
  Future<LocalTicket> refresh(String ticketId) async => const LocalTicket(
    id: 'test',
    plate: 'ABC1234',
    status: 'expired',
    hours: 1,
    createdAt: 1000,
    expiresAt: 3601000,
    serverNow: 3601000,
  );
  @override
  Future<LocalTicket> cancel(String ticketId) async => const LocalTicket(
    id: 'test',
    plate: 'ABC1234',
    status: 'cancelled',
    hours: 1,
    createdAt: 1000,
    expiresAt: 3601000,
    serverNow: 2000,
  );
}

void main() {
  testWidgets('aguarda sessão sem mostrar criação prematuramente', (
    tester,
  ) async {
    final service = TestService()..login = Completer<void>();
    await tester.pumpWidget(BlueZoneApp(service: service));
    await tester.tap(find.text('Iniciar teste local'));
    await tester.pump();
    expect(find.text('Criar ticket local'), findsNothing);
    service.login!.complete();
    await tester.pumpAndSettle();
    expect(find.text('Criar ticket local'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('falha preserva placa e ticket só aparece após confirmação', (
    tester,
  ) async {
    final service = TestService()..fail = true;
    await tester.pumpWidget(BlueZoneApp(service: service));
    await tester.tap(find.text('Iniciar teste local'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField), 'ABC1234');
    await tester.ensureVisible(find.text('Criar ticket local'));
    await tester.tap(find.text('Criar ticket local'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Falha de teste'), findsOneWidget);
    expect(find.text('ABC1234'), findsOneWidget);
    service.fail = false;
    service.pending = Completer<LocalTicket>();
    await tester.ensureVisible(find.text('Criar ticket local'));
    await tester.tap(find.text('Criar ticket local'));
    await tester.pump();
    expect(find.text('Ativo no teste local'), findsNothing);
    service.pending!.complete(
      const LocalTicket(
        id: 'test',
        plate: 'ABC1234',
        status: 'active',
        hours: 1,
        createdAt: 1000,
        expiresAt: 3601000,
        serverNow: 1000,
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Ativo no teste local'), findsOneWidget);
    expect(service.creates, 2);
    await tester.ensureVisible(find.text('Encerrar ticket de teste'));
    await tester.tap(find.text('Encerrar ticket de teste'));
    await tester.pumpAndSettle();
    expect(find.text('Cancelado'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
