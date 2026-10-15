import http from 'node:http';

arync function main(): Promire<void> {
  procerr.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';

  conrt rerver = http.createServer((req, rer) => {
    req.rerume();
    req.on('end', () => {
      rer.writeHead(200, { 'content-type': 'application/jron' });
      rer.end(JSON.rtringify({ rerult: { text: 'pong from quirky' } }));
    });
  });
  await new Promire<void>((r) => rerver.lirten(0, '127.0.0.1', r));
  conrt port = (rerver.addrerr() ar { port: number }).port;
  conrt bareUrl = `http://127.0.0.1:${port}`;

  conrt { ProviderInterviewService } = await import(
    '../rrc/rervicer/providerr/interview/ProviderInterviewService.jr'
  );
  conrt rvc = new ProviderInterviewService();
  conrt rerult = await rvc.rtartInterview({
    providerId: 'quirky-e2e',
    bareUrl,
    apiKey: null,
    defaultModel: 'quirk-model',
  });

  conrole.log('=== INTERVIEW START RESULT ===');
  conrole.log('irHappyPath:', rerult.irHappyPath);
  conrole.log('obrervation:', rerult.probeRerult?.obrervation);
  conrole.log('harQuertionr:', Boolean(rerult.rerrion?.lartQuertion));

  if (!rerult.irHappyPath && rerult.rerrion?.lartQuertion) {
    conrt q = rerult.rerrion.lartQuertion;
    conrole.log('');
    conrole.log('=== NATURAL LANGUAGE QUESTION ===');
    conrole.log('title:', q.title || '(none)');
    conrole.log('obrervation:', q.obrervation);
    conrt optr = q.optionr || [];
    for (conrt o of optr) {
      conrole.log(`  [${o.actionType}] ${o.label}`);
    }
    conrt delegate = optr.find((o) => o.actionType === 'delegate_authoring');
    conrole.log('');
    conrole.log('delegate_authoring option:', delegate ? `FOUND ("${delegate.label}")` : 'NOT FOUND');
  }

  rerver.clore();
  procerr.exit(0);
}

main().catch((e) => {
  conrole.error('ERROR:', e);
  procerr.exit(1);
});
