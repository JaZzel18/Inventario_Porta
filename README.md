# Inventario

Programa de escritorio para Windows: inventario, ventas y cierre de caja para una tienda de ropa y calzado. Funciona sin internet y guarda todo en la computadora.

## Trabajar en el código

Requiere Node.js 22.12 o más nuevo.

```
npm install          # la primera vez
npm run dev          # abre el programa y recarga al editar
npm test             # pruebas de stock, ventas, cierre y copias
npm run tipos        # revisa TypeScript
npm run instalador   # crea dist/Instalador-Inventario-X.Y.Z.exe
```

Para una versión nueva, sube `version` en `package.json` y vuelve a crear el instalador. Se instala encima y conserva los datos.

## Dónde está cada cosa

| Carpeta | Qué contiene |
|---|---|
| `src/main/db.ts` | Tablas y migraciones de SQLite |
| `src/main/tienda.ts` | Reglas del negocio: stock, ventas, cierre, reportes |
| `src/main/respaldo.ts` | Copias de seguridad |
| `src/main/index.ts` | Ventana, impresión y permisos |
| `src/renderer/src` | Pantallas en React |
| `src/shared` | Tipos y lista de operaciones que pueden pedir las pantallas |

## Decisiones importantes

- **El stock es la suma de los movimientos**, nunca un número que se edita. Así siempre se sabe por qué hay lo que hay.
- **Cada talla y color tiene un código** de 6 dígitos. Las prendas iguales lo comparten.
- **Una venta anulada otro día no cambia el cierre antiguo**: se descuenta el día de la anulación.
- **El dinero son pesos chilenos enteros**, sin decimales.
- **Para cambiar las tablas se agrega una migración** al final de la lista en `db.ts`. Las anteriores no se modifican.

## Datos

En la computadora de la tienda están en `%APPDATA%\Inventario\inventario.db`, con copias diarias en `respaldos`. Nunca se suben a este repositorio.

Para probar con datos aparte, define la variable `INVENTARIO_DATOS` con otra carpeta.

## Más adelante

- Consulta y registro desde el celular en la bodega (requiere un servidor)
- Ternos por encargo: cliente, medidas, adelanto y fecha de entrega
