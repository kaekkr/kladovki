import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import { environment } from '../../../environments/environment';
import { OwnerDeclaration, User, UserStatus } from '../auth/auth.models';

/** 'approve' also unblocks a blocked resident. */
export type ReviewAction = 'approve' | 'block';

export interface EgovTest {
  available: boolean;
  former_owner_ids: string[];
}

/** Residents of a ЖК (ownership is confirmed by egov; the ОСИ may block). */
@Injectable({ providedIn: 'root' })
export class ResidentService {
  private http = inject(HttpClient);
  private baseUrl = environment.apiUrl;

  listByJK(jkId: string, status: UserStatus | '' = '') {
    return this.http.get<User[]>(`${this.baseUrl}/residents/jk/${jkId}`, { params: { status } });
  }

  review(userId: string, action: ReviewAction, comment = '') {
    return this.http.patch<{ message: string }>(`${this.baseUrl}/residents/${userId}/${action}`, { comment });
  }

  /** ОСИ sets a temporary password for a resident (shown once, to hand over in person). */
  resetPassword(userId: string) {
    return this.http.post<{ temporary_password: string }>(`${this.baseUrl}/residents/${userId}/reset-password`, {});
  }

  /** Test deployments: whom the egov stub calls a former owner. `available` is false with a real register. */
  egovTest() {
    return this.http.get<EgovTest>(`${this.baseUrl}/residents/egov-test`);
  }

  /** Test deployments: the stub's answer about a resident; the app asks it at their next login. */
  setEgovTest(userId: string, owns: boolean) {
    return this.http.put<{ message: string }>(`${this.baseUrl}/residents/${userId}/egov-test`, { owns });
  }

  /** An account from before the egov check asks egov again; found premises activate it. */
  recheckOwnership(owner: OwnerDeclaration) {
    return this.http.put<{ message: string }>(`${this.baseUrl}/me/verification`, owner);
  }
}
