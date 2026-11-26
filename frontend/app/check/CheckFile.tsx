'use client';

import React from 'react';
import { AppPage } from '../components/appshell/shellContext';
import { useAuth } from '../context/AuthContext';
import CsvCheckPanel from '../dashboard/CsvCheckPanel';

/**
 * Check an exchange export (M6 §1; design v5 step 4) for people whose trades are in an exchange app. One heading and one sentence, then a
 * drop zone. The page opens signed out and in demo mode (IA v4); the check of an own file runs only for a signed-in account (the server
 * refuses the others with a printed message), so the drop zone says so on one line. A visitor's banner names what the page can show them:
 * the sample file and public prices.
 */
export default function CheckFile() {
  const { accessToken, refreshAccessToken } = useAuth();
  return (
    <AppPage title="Check an exchange export" description="Compare an exchange's export with Binance public prices, fill by fill. Nothing is stored."
      sourceText={accessToken ? 'Your file, measured against Binance public trades' : 'No account: sample file and public prices'}>
      <div className="flex max-w-[900px] flex-col gap-4">
        <CsvCheckPanel mlBaseUrl={process.env.NEXT_PUBLIC_ML_URL ?? 'http://localhost:8000'} accessToken={accessToken} refreshAccessToken={refreshAccessToken} />
      </div>
    </AppPage>
  );
}
