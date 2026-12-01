import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'local_api.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(BlueZoneApp(service: LocalParkingApi()));
}
