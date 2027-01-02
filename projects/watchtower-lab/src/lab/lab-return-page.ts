import { inject, Injectable } from '@angular/core';
import { LabWorkspace } from './lab-workspace.service';

/** A lab page, as the nav lists it. */
export interface LabPageLink {
  path: string;
  label: string;
  /**
   * The setting its link opened Settings at, by its id: closing Settings gives
   * that link the focus back.
   */
  setting?: string;
}

const START: LabPageLink = { path: 'scenarios', label: 'Scenarios' };

/**
 * The lab page shown, or under Settings, which lies over it: where closing
 * that leads, after a reload too. Scenarios, the start page, until one is
 * shown.
 */
@Injectable({ providedIn: 'root' })
export class LabReturnPage {
  readonly page = inject(LabWorkspace).signal('return-page', START);
}
