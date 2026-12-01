String normalizePlate(String value) =>
    value.trim().toUpperCase().replaceAll(RegExp(r'[-\s]'), '');
String? validatePlate(String? value) =>
    RegExp(r'^[A-Z]{3}(?:[0-9]{4}|[0-9][A-Z][0-9]{2})$')
        .hasMatch(normalizePlate(value ?? ''))
    ? null
    : 'Use uma placa fictícia: ABC1234 ou ABC1D23.';

class LocalTicket {
  final String id, plate, status;
  final int hours, createdAt, expiresAt, serverNow;
  const LocalTicket({
    required this.id,
    required this.plate,
    required this.status,
    required this.hours,
    required this.createdAt,
    required this.expiresAt,
    required this.serverNow,
  });
  factory LocalTicket.fromJson(Map<String, dynamic> json) => LocalTicket(
    id: json['id'] as String,
    plate: json['plate'] as String,
    status: json['status'] as String,
    hours: json['hours'] as int,
    createdAt: json['createdAt'] as int,
    expiresAt: json['expiresAt'] as int,
    serverNow: json['serverNow'] as int,
  );
  Duration remaining(Duration elapsed) => status != 'active'
      ? Duration.zero
      : Duration(
          milliseconds: (expiresAt - serverNow - elapsed.inMilliseconds).clamp(
            0,
            4 * 3600000,
          ),
        );
}

abstract interface class ParkingService {
  String newSubmissionId();
  Future<void> signIn();
  Future<LocalTicket> createTicket(
    String submissionId,
    String plate,
    int hours,
  );
  Future<LocalTicket> refresh(String ticketId);
  Future<LocalTicket> cancel(String ticketId);
}
