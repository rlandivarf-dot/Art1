# Cuento Sonoro Generativo (Web 1 + Web 2)

Proyecto listo para subir a GitHub con dos páginas hechas con **p5.js**:

- **Web 1 (`web1.html`)**: importa múltiples audios, crea una ilustración generativa única por audio, calcula un resumen visual y permite exportar todo para impresión y uso posterior.
- **Web 2 (`web2.html`)**: usa la cámara del móvil para reconocer ilustraciones impresas con los resúmenes exportados y reproducir automáticamente el audio correspondiente.

## Uso rápido

1. Abre `web1.html` en navegador.
2. Carga varios audios (`.mp3`, `.wav`, `.ogg`, etc.).
3. Espera a que se generen ilustraciones + resumen.
4. Exporta:
   - `manifest.json` (resúmenes + audios embebidos en DataURL),
   - ilustraciones PNG individuales,
   - hoja de impresión (`print-sheet.png`).
5. En móvil, abre `web2.html`.
6. Pulsa **Activar cámara y audio**.
7. Carga `manifest.json`.
8. Apunta la cámara a una ilustración impresa y se reproducirá el audio detectado.

## Notas de compatibilidad móvil

- iOS/Android: funciona desde navegador moderno (Safari/Chrome) con permiso de cámara.
- Por políticas de autoplay, se requiere el toque inicial del botón **Activar cámara y audio**.
- No usa QR ni WebAR.

