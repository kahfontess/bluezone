import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:bluezone_citizen/local_api.dart';

void main() {
  test('cliente não envia dados para serviço externo', () {
    expect(
      () => LocalParkingApi(address: 'https://example.com'),
      throwsA(isA<ParkingApiError>()),
    );
  });
  test(
    'sessão e criação usam perfil cidadão, bearer e protocolo estável',
    () async {
      var calls = 0;
      final api = LocalParkingApi(
        client: MockClient((request) async {
          calls++;
          if (calls == 1) {
            expect(jsonDecode(request.body)['role'], 'citizen');
            return http.Response(
              '{"environment":"local-test","role":"citizen","token":"test-token"}',
              201,
            );
          }
          expect(request.headers['Authorization'], 'Bearer test-token');
          expect(jsonDecode(request.body)['plate'], 'ABC1234');
          expect(jsonDecode(request.body)['submissionId'], 'ticket-test-0001');
          return http.Response(
            jsonEncode({
              'ticket': {
                'id': 'protocol',
                'plate': 'ABC1234',
                'status': 'active',
                'hours': 2,
                'createdAt': 1000,
                'expiresAt': 7201000,
                'serverNow': 1000,
              },
            }),
            201,
          );
        }),
      );
      await api.signIn();
      expect(
        (await api.createTicket('ticket-test-0001', 'abc-1234', 2)).id,
        'protocol',
      );
      expect(calls, 2);
    },
  );
  test('conflito, resposta inválida e ambiente incorreto viram erro', () async {
    for (final response in [
      http.Response('{"error":"Conflito de teste"}', 409),
      http.Response('invalid', 200),
      http.Response('{"environment":"production","token":"x"}', 201),
    ]) {
      final api = LocalParkingApi(client: MockClient((_) async => response));
      await expectLater(api.signIn(), throwsA(isA<ParkingApiError>()));
    }
  });
}
