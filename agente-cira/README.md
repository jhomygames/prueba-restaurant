# agente-cira

Guion, conocimiento, herramientas, validación y configuración de Vapi de **Cira**, la
recepcionista virtual de la demo. ESM sin dependencias, compartido por el Worker de demo,
el servidor Node y los scripts.

Documentación completa, contrato con el Worker y pasos del dueño: [`docs/CIRA-AGENTE.md`](../docs/CIRA-AGENTE.md).

```bash
node scripts/test-cira.mjs                 # pruebas sin red
node scripts/test-inyeccion/run.mjs        # batería de prompt injection (modo servidor)
node scripts/cira-vapi.mjs plan            # regenera asistente.ejemplo.json
```

Si cambias `prompt.js`, `conocimiento.js` o `herramientas.js`: pasa las dos pruebas, regenera
`asistente.ejemplo.json` con `plan` y, cuando el asistente exista, `actualizar --si`.
