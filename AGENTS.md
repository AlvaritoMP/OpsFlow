# OpsFlow — reglas para agentes

Estas reglas aplican siempre en este proyecto.

## Git y despliegue

- NO ejecutes `git commit`, `git push`, `git tag`, `git merge` ni `git rebase` a menos que te lo pida expresamente. El despliegue al VPS se hace manualmente tras mi revisión.
- Puedes usar `git status` o `git diff` solo para lectura si lo necesitas.
- Al finalizar, resume brevemente los archivos modificados y sugiere un mensaje de commit corto en texto plano.

## Pruebas locales y navegador

- NO levantes servidores de desarrollo (`npm run dev`, `yarn dev`, etc.) ni abras el navegador interno de Cursor para pruebas visuales en `localhost`.
- Las pruebas visuales las realizo yo directamente en el VPS después del deploy.
- Antes de dar por terminada una tarea compleja, puedes ejecutar únicamente un chequeo estático o build rápido en consola (ej. `tsc --noEmit` o `npm run build`) si es necesario validar que no hay errores de compilación.
