import { Component } from '@angular/core';

/** Illustration: a house in section, a row of storage rooms under the flats, one of them free. */
@Component({
  selector: 'app-house-art',
  standalone: true,
  templateUrl: './house.svg',
  styleUrl: './house-art.css',
})
export class HouseArt {}

/** The same row of rooms as a strip, for phones. */
@Component({
  selector: 'app-room-row-art',
  standalone: true,
  templateUrl: './row.svg',
  styleUrl: './house-art.css',
})
export class RoomRowArt {}
