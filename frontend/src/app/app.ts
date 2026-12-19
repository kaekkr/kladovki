import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { PageFocus } from './core/page-navigation';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App {
  constructor() {
    inject(PageFocus).start();
  }
}
