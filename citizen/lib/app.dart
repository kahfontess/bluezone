import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'domain.dart';

class BlueZoneApp extends StatelessWidget {
  final ParkingService service;
  const BlueZoneApp({super.key, required this.service});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'BlueZone · local',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff174d9b)),
      useMaterial3: true,
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
      ),
    ),
    home: CitizenPage(service: service),
  );
}

class CitizenPage extends StatefulWidget {
  final ParkingService service;
  const CitizenPage({super.key, required this.service});
  @override
  State<CitizenPage> createState() => _CitizenPageState();
}

class _CitizenPageState extends State<CitizenPage> {
  final _plate = TextEditingController(), _form = GlobalKey<FormState>();
  final _clock = Stopwatch();
  Timer? _timer;
  LocalTicket? _ticket;
  String? _error;
  late String _submission;
  bool _signedIn = false, _busy = false;
  int _hours = 1;
  @override
  void initState() {
    super.initState();
    _submission = widget.service.newSubmissionId();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _ticket != null) {
        setState(() {});
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _plate.dispose();
    super.dispose();
  }

  Future<void> _perform(Future<void> Function() action) async {
    if (_busy) {
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (error) {
      if (mounted) {
        setState(() => _error = error.toString());
      }
    } finally {
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  void _receive(LocalTicket ticket) {
    if (!mounted) {
      return;
    }
    _clock.reset();
    _clock.start();
    setState(() => _ticket = ticket);
  }

  Future<void> _start() => _perform(() async {
    await widget.service.signIn();
    if (mounted) {
      setState(() => _signedIn = true);
    }
  });
  Future<void> _create() async {
    if (!_form.currentState!.validate()) {
      return;
    }
    await _perform(() async {
      _receive(
        await widget.service.createTicket(_submission, _plate.text, _hours),
      );
    });
  }

  Future<void> _refresh() => _perform(() async {
    _receive(await widget.service.refresh(_ticket!.id));
  });
  Future<void> _cancel() => _perform(() async {
    _receive(await widget.service.cancel(_ticket!.id));
  });
  void _new() {
    setState(() {
      _ticket = null;
      _error = null;
      _submission = widget.service.newSubmissionId();
    });
  }

  @override
  Widget build(BuildContext context) {
    final ticket = _ticket, remaining = ticket?.remaining(_clock.elapsed);
    final status = ticket?.status == 'cancelled'
        ? 'Cancelado'
        : ticket?.status == 'expired' || (remaining?.inMilliseconds ?? 1) == 0
        ? 'Expirado'
        : 'Ativo no teste local';
    return Scaffold(
      appBar: AppBar(title: const Text('BlueZone · cidadão')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 580),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Icon(
                    Icons.local_parking,
                    size: 64,
                    color: Color(0xff174d9b),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    'Estacionamento em teste',
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Use placas fictícias. Os tickets ficam somente neste computador e não são válidos para estacionar em vias públicas. Não há cobrança, Pix ou pagamento por cartão.',
                  ),
                  const SizedBox(height: 26),
                  if (!_signedIn)
                    FilledButton(
                      onPressed: _busy ? null : _start,
                      child: Text(_busy ? 'Iniciando…' : 'Iniciar teste local'),
                    )
                  else if (ticket == null)
                    Form(
                      key: _form,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          TextFormField(
                            controller: _plate,
                            enabled: !_busy,
                            validator: validatePlate,
                            maxLength: 9,
                            textCapitalization: TextCapitalization.characters,
                            decoration: const InputDecoration(
                              labelText: 'Placa fictícia',
                              hintText: 'ABC1D23',
                            ),
                          ),
                          const SizedBox(height: 18),
                          DropdownButtonFormField<int>(
                            initialValue: _hours,
                            decoration: const InputDecoration(
                              labelText: 'Duração do teste',
                            ),
                            items: [
                              for (var hour = 1; hour <= 4; hour++)
                                DropdownMenuItem(
                                  value: hour,
                                  child: Text('$hour hora(s)'),
                                ),
                            ],
                            onChanged: _busy
                                ? null
                                : (value) =>
                                      setState(() => _hours = value ?? 1),
                          ),
                          const SizedBox(height: 24),
                          FilledButton(
                            onPressed: _busy ? null : _create,
                            child: Text(
                              _busy ? 'Registrando…' : 'Criar ticket local',
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              ticket.plate,
                              style: Theme.of(context).textTheme.headlineLarge,
                            ),
                            const SizedBox(height: 14),
                            Text(
                              status,
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                            const SizedBox(height: 12),
                            Text('Duração: ${ticket.hours} hora(s)'),
                            Text(
                              'Tempo restante: ${remaining!.inHours.toString().padLeft(2, '0')}:${(remaining.inMinutes % 60).toString().padLeft(2, '0')}:${(remaining.inSeconds % 60).toString().padLeft(2, '0')}',
                            ),
                            const SizedBox(height: 12),
                            SelectableText('Protocolo local: ${ticket.id}'),
                            const SizedBox(height: 20),
                            OutlinedButton(
                              onPressed: _busy ? null : _refresh,
                              child: const Text('Atualizar pelo servidor'),
                            ),
                            if (ticket.status == 'active' &&
                                remaining.inMilliseconds > 0)
                              TextButton(
                                onPressed: _busy ? null : _cancel,
                                child: const Text('Encerrar ticket de teste'),
                              ),
                            if (ticket.status != 'active' ||
                                remaining.inMilliseconds == 0)
                              FilledButton(
                                onPressed: _busy ? null : _new,
                                child: const Text('Novo teste'),
                              ),
                          ],
                        ),
                      ),
                    ),
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 20),
                      child: Semantics(
                        liveRegion: true,
                        child: Text(
                          _error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    ),
                  const SizedBox(height: 26),
                  const Text(
                    'O módulo fiscal consulta a mesma API local. Mapa e serviços de pagamento não estão conectados nesta revisão.',
                    style: TextStyle(fontSize: 13),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
