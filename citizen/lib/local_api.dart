import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'domain.dart';

class ParkingApiError implements Exception {
  final String message;
  const ParkingApiError(this.message);
  @override
  String toString() => message;
}

class LocalParkingApi implements ParkingService {
  final http.Client _client;
  final Uri base;
  String? _token;
  LocalParkingApi({http.Client? client, String? address})
    : _client = client ?? http.Client(),
      base = _address(address);
  static Uri _address(String? address) {
    const configured = String.fromEnvironment('BLUEZONE_API_URL');
    final fallback = !kIsWeb && defaultTargetPlatform == TargetPlatform.android
        ? 'http://10.0.2.2:18092'
        : 'http://127.0.0.1:18092';
    final uri = Uri.parse(
      address ?? (configured.isNotEmpty ? configured : fallback),
    );
    if (uri.scheme != 'http' ||
        !['localhost', '127.0.0.1', '10.0.2.2', '::1'].contains(uri.host) ||
        uri.hasQuery ||
        uri.hasFragment ||
        (uri.path.isNotEmpty && uri.path != '/')) {
      throw const ParkingApiError('Configure a API local conforme o README.');
    }
    return uri;
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path, [
    Map<String, Object>? body,
  ]) async {
    try {
      final request = http.Request(method, base.resolve(path));
      request.headers['Content-Type'] = 'application/json';
      if (_token != null) {
        request.headers['Authorization'] = 'Bearer $_token';
      }
      if (body != null) {
        request.body = jsonEncode(body);
      }
      final response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 15));
      if (response.body.length > 1024 * 1024) {
        throw const ParkingApiError('Resposta local inválida.');
      }
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode >= 400) {
        throw ParkingApiError(
          data['error'] is String
              ? data['error'] as String
              : 'Falha na operação local.',
        );
      }
      return data;
    } on ParkingApiError {
      rethrow;
    } catch (_) {
      throw const ParkingApiError(
        'Não foi possível conectar à API local. Tente novamente.',
      );
    }
  }

  @override
  String newSubmissionId() {
    final random = Random.secure();
    return base64UrlEncode(List.generate(18, (_) => random.nextInt(256)))
        .replaceAll('=', '');
  }

  @override
  Future<void> signIn() async {
    final data = await _request('POST', '/api/sessions', {'role': 'citizen'});
    if (data['environment'] != 'local-test' ||
        data['role'] != 'citizen' ||
        data['token'] is! String) {
      throw const ParkingApiError(
        'Esta aplicação exige a API local de testes.',
      );
    }
    _token = data['token'] as String;
  }

  @override
  Future<LocalTicket> createTicket(
    String submissionId,
    String plate,
    int hours,
  ) async => LocalTicket.fromJson(
    (await _request('POST', '/api/tickets', {
          'submissionId': submissionId,
          'plate': normalizePlate(plate),
          'hours': hours,
        }))['ticket']
        as Map<String, dynamic>,
  );
  @override
  Future<LocalTicket> refresh(String ticketId) async => LocalTicket.fromJson(
    (await _request('GET', '/api/tickets/$ticketId'))['ticket']
        as Map<String, dynamic>,
  );
  @override
  Future<LocalTicket> cancel(String ticketId) async => LocalTicket.fromJson(
    (await _request('DELETE', '/api/tickets/$ticketId'))['ticket']
        as Map<String, dynamic>,
  );
}
