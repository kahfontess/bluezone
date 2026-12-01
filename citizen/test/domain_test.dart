import 'package:flutter_test/flutter_test.dart';
import 'package:bluezone_citizen/domain.dart';

void main() {
  test('normaliza placas e rejeita formatos inválidos', () {
    expect(normalizePlate(' ab c-1234 '), 'ABC1234');
    expect(validatePlate('abc1d23'), isNull);
    for (final plate in ['', 'ABC', 'AB12345', 'ABC@1234', 'ÁBC1234']) {
      expect(validatePlate(plate), isNotNull);
    }
  });
  test(
    'contagem usa relógio recebido e nunca fica negativa nem conta cancelados',
    () {
      const ticket = LocalTicket(
        id: 'test',
        plate: 'ABC1234',
        status: 'active',
        hours: 2,
        createdAt: 1000,
        expiresAt: 7201000,
        serverNow: 3601000,
      );
      expect(
        ticket.remaining(const Duration(minutes: 10)),
        const Duration(minutes: 50),
      );
      expect(ticket.remaining(const Duration(hours: 3)), Duration.zero);
      const cancelled = LocalTicket(
        id: 'test',
        plate: 'ABC1234',
        status: 'cancelled',
        hours: 2,
        createdAt: 1000,
        expiresAt: 7201000,
        serverNow: 3601000,
      );
      expect(cancelled.remaining(Duration.zero), Duration.zero);
    },
  );
}
