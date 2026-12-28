import { Component, DOCUMENT, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { PageFocus } from './core/page-navigation';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App {
  private document = inject(DOCUMENT);

  constructor() {
    inject(PageFocus).start();
  }

  /** The «Подключаемся…» screen lives in index.html, so it is there before Angular starts. */
  removeStartScreen(): void {
    this.document.getElementById('start-screen')?.remove();
  }
}
