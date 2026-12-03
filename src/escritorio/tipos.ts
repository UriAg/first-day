import type { ComponentType, ReactNode } from 'react';
import type { Size, WindowLayout } from './ventanas/gestor';

/** Lo que el escritorio le pasa a una app abierta. */
export interface AppContext {
  /** La ventana está al frente y no está minimizada. */
  focused: boolean;
  /** Cambia el título de la ventana (por ejemplo, la terminal muestra el directorio). */
  setTitle: (title: string) => void;
  /** Abre otra app del escritorio (por ejemplo, un link del chat abre el Navegador). */
  openApp: (id: string) => void;
}

/** Notificación del escritorio, como las de un entorno Linux real. Al tocarla se abre su app. */
export interface DesktopNotification {
  id: string;
  appId: string;
  title: string;
  body: string;
}

/** Una app del escritorio. Cada capítulo arma su escritorio con su propia lista. */
export interface AppDefinition {
  id: string;
  /** Nombre en el menú, en el escritorio y en el panel. */
  name: string;
  /** Título inicial de la ventana (por defecto, el nombre). */
  title?: string;
  icon: ComponentType<{ size?: number }>;
  defaultSize: Size;
  /** Aparece como ícono en el escritorio. */
  onDesktop?: boolean;
  /** Aparece como lanzador fijo en el panel. */
  pinned?: boolean;
  render: (ctx: AppContext) => ReactNode;
}

/** Ventana que el escritorio abre al arrancar, con su ubicación relativa al área. */
export interface InitialWindow {
  id: string;
  layout?: WindowLayout;
  /** Fracciones del área (0 a 1): x, y, ancho y alto. */
  frame?: { x: number; y: number; width: number; height: number };
}
