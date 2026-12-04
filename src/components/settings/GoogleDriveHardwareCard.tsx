import React, { useState } from 'react';
import JSZip from 'jszip';
import {
  HardDrive,
  Cloud,
  CheckCircle2,
  Download,
  RefreshCw,
  FolderArchive,
  FolderPlus,
  FileSpreadsheet,
  FileText,
  FileCode,
  ExternalLink,
  Check,
  Copy,
  Sparkles,
  Hash
} from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { api, localVault } from '../../lib/api';
import { generateFullLedgerCSV } from '../../lib/csvExport';
import { buildReportsPdfDoc } from '../../lib/pdfExport';
import { playReturnMoneySound } from '../../lib/soundEffects';

export const GoogleDriveHardwareCard: React.FC = () => {
  const { showToast } = useToast();
  const { user, isAuthenticated } = useAuth();

  const todayStr = new Date().toISOString().split('T')[0];
  const accountNo = user?.account_number || 'FF-LOCAL-VAULT';

  // Step 2: Named folder / Drive state
  const [folderNameInput, setFolderNameInput] = useState<string>(
    `FinancialFree_${accountNo}_${todayStr}`
  );
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isDriveSaving, setIsDriveSaving] = useState(false);
  const [copiedAccountNo, setCopiedAccountNo] = useState(false);
  const [lastDriveBackup, setLastDriveBackup] = useState<string | null>(() => {
    try {
      return localStorage.getItem('financialfree_last_gdrive_file_backup');
    } catch {
      return null;
    }
  });

  // Hardware Storage state
  const [isExportingBundle, setIsExportingBundle] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [lastHardwareBackup, setLastHardwareBackup] = useState<string | null>(() => {
    try {
      return localStorage.getItem('financialfree_last_hardware_backup');
    } catch {
      return null;
    }
  });

  // Helper to fetch freshest ledger data (server or local vault)
  const getLedgerData = async () => {
    try {
      return await api.exportBackup();
    } catch {
      const people = localVault.getPeople();
      const transactions = localVault.getTransactions();
      const reminders = localVault.getReminders();
      return {
        people,
        transactions,
        reminders,
        user: { email: user?.email || 'local@financialfree.app', account_number: accountNo },
        exportedAt: new Date().toISOString(),
        version: '6.5.0'
      };
    }
  };

  // Helper: File System Access API write with universal download fallback
  const saveFileToHardware = async (
    blob: Blob,
    suggestedName: string,
    fileTypeDesc: string,
    mimeType: string,
    extension: string
  ) => {
    if ('showSaveFilePicker' in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName,
          types: [
            {
              description: fileTypeDesc,
              accept: { [mimeType]: [`.${extension}`] }
            }
          ]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
      } catch (err: any) {
        if (err.name === 'AbortError') return false;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  };

  // Step 2A: Create a Google Drive backup file tagged with the user's Account Number
  const handleCreateGoogleDriveFile = async () => {
    setIsDriveSaving(true);
    try {
      const backup = await getLedgerData();
      const drivePayload = {
        _app: 'FinancialFree',
        _version: '6.5.0',
        _format: 'google-drive-database-backup',
        _accountNumber: accountNo,
        _accountEmail: user?.email || '',
        _cloudStorageCompatible: true,
        _timestamp: new Date().toISOString(),
        _targetDriveFolder: folderNameInput.trim() || `FinancialFree_${accountNo}`,
        metadata: {
          accountNumber: accountNo,
          peopleCount: backup.people?.length || 0,
          transactionCount: backup.transactions?.length || 0,
          reminderCount: backup.reminders?.length || 0
        },
        payload: backup
      };

      const dateStr = new Date().toISOString().split('T')[0];
      const fileName = `financialfree_${accountNo}_drive_${dateStr}.json`;
      const blob = new Blob([JSON.stringify(drivePayload, null, 2)], {
        type: 'application/json'
      });

      const saved = await saveFileToHardware(
        blob,
        fileName,
        'Google Drive Ledger Backup File',
        'application/json',
        'json'
      );

      if (saved) {
        const nowIso = new Date().toISOString();
        setLastDriveBackup(nowIso);
        localStorage.setItem('financialfree_last_gdrive_file_backup', nowIso);
        showToast(
          `Drive backup file created for Account ${accountNo}: ${fileName}`,
          'success'
        );
        playReturnMoneySound();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to create Google Drive backup file', 'error');
    } finally {
      setIsDriveSaving(false);
    }
  };

  // Step 2B: Create a named local folder & write complete account backup files inside
  const handleCreateFolderAndSaveData = async () => {
    const cleanFolderName =
      (folderNameInput || `FinancialFree_${accountNo}_${todayStr}`)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_') || `FinancialFree_${accountNo}`;

    setIsCreatingFolder(true);
    try {
      const backup = await getLedgerData();
      const dateStr = new Date().toISOString().split('T')[0];
      const people = backup.people || [];
      const transactions = backup.transactions || [];

      const jsonContent = JSON.stringify(
        {
          account_number: accountNo,
          account_email: user?.email || '',
          folder_name: cleanFolderName,
          saved_at: new Date().toISOString(),
          ...backup
        },
        null,
        2
      );

      const csvContent = generateFullLedgerCSV({
        people,
        transactions,
        currencyCode: 'INR',
        currencySymbol: '₹'
      });

      const totalGiven = transactions
        .filter(t => t.transaction_type === 'given')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const totalReturned = transactions
        .filter(t => t.transaction_type === 'returned')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);

      const pdfDoc = buildReportsPdfDoc(transactions, `ACCOUNT ${accountNo} ARCHIVE`, {
        given: totalGiven,
        returned: totalReturned,
        net: totalGiven - totalReturned,
        totalCount: transactions.length,
        periodLabel: `Account ${accountNo} (${dateStr})`
      });
      const pdfBlob = pdfDoc.output('blob');

      const manifestText = [
        'FINANCIALFREE ACCOUNT VAULT MANIFEST',
        `Account Number : ${accountNo}`,
        `Account Email  : ${user?.email || 'Local Session'}`,
        `Folder Name    : ${cleanFolderName}`,
        `Saved At       : ${new Date().toISOString()}`,
        `Contacts Saved : ${people.length}`,
        `Ledger Records : ${transactions.length}`,
        '',
        'Files inside this folder:',
        `1. database_${dateStr}.json`,
        `2. transactions_${dateStr}.csv`,
        `3. statement_${dateStr}.pdf`
      ].join('\n');

      if ('showDirectoryPicker' in window) {
        try {
          const rootHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
          const subDirHandle = await rootHandle.getDirectoryHandle(cleanFolderName, { create: true });

          const writeToDir = async (name: string, content: BlobPart | Blob) => {
            const fileHandle = await subDirHandle.getFileHandle(name, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(content);
            await writable.close();
          };

          await writeToDir(`database_${dateStr}.json`, jsonContent);
          await writeToDir(`transactions_${dateStr}.csv`, csvContent);
          await writeToDir(`statement_${dateStr}.pdf`, pdfBlob);
          await writeToDir('account_manifest.txt', manifestText);

          const nowIso = new Date().toISOString();
          setLastHardwareBackup(nowIso);
          localStorage.setItem('financialfree_last_hardware_backup', nowIso);
          showToast(
            `Created folder "${cleanFolderName}" and saved all data for Account ${accountNo}!`,
            'success'
          );
          playReturnMoneySound();
          return;
        } catch (err: any) {
          if (err.name === 'AbortError') {
            return;
          }
        }
      }

      // Universal ZIP folder fallback (Android / iOS / restricted iframe contexts)
      const zip = new JSZip();
      const folder = zip.folder(cleanFolderName) || zip;
      folder.file(`database_${dateStr}.json`, jsonContent);
      folder.file(`transactions_${dateStr}.csv`, csvContent);
      folder.file(`statement_${dateStr}.pdf`, pdfBlob);
      folder.file('account_manifest.txt', manifestText);

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 }
      });

      const saved = await saveFileToHardware(
        zipBlob,
        `${cleanFolderName}.zip`,
        'FinancialFree Named Folder Archive (.zip)',
        'application/zip',
        'zip'
      );

      if (saved) {
        const nowIso = new Date().toISOString();
        setLastHardwareBackup(nowIso);
        localStorage.setItem('financialfree_last_hardware_backup', nowIso);
        showToast(
          `Saved folder package "${cleanFolderName}.zip" for Account ${accountNo}!`,
          'success'
        );
        playReturnMoneySound();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to create backup folder', 'error');
    } finally {
      setIsCreatingFolder(false);
    }
  };

  // Universal Bundle: JSON + CSV + PDF bundled in a ZIP
  const handleSaveUniversalHardwareBundle = async () => {
    setIsExportingBundle(true);
    try {
      const backup = await getLedgerData();
      const dateStr = new Date().toISOString().split('T')[0];
      const people = backup.people || [];
      const transactions = backup.transactions || [];

      const jsonContent = JSON.stringify(backup, null, 2);
      const csvContent = generateFullLedgerCSV({
        people,
        transactions,
        currencyCode: 'INR',
        currencySymbol: '₹'
      });

      const totalGiven = transactions
        .filter(t => t.transaction_type === 'given')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const totalReturned = transactions
        .filter(t => t.transaction_type === 'returned')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);

      const pdfDoc = buildReportsPdfDoc(transactions, 'HARDWARE BACKUP STATEMENT', {
        given: totalGiven,
        returned: totalReturned,
        net: totalGiven - totalReturned,
        totalCount: transactions.length,
        periodLabel: `Account ${accountNo} Ledger Archive (${dateStr})`
      });
      const pdfBlob = pdfDoc.output('blob');

      const zip = new JSZip();
      const folder = zip.folder(`FinancialFree_${accountNo}_Hardware_${dateStr}`) || zip;
      folder.file(`database_${dateStr}.json`, jsonContent);
      folder.file(`transactions_${dateStr}.csv`, csvContent);
      folder.file(`statement_${dateStr}.pdf`, pdfBlob);
      folder.file(
        'README_HARDWARE_RESTORE.txt',
        `FINANCIALFREE HARDWARE BACKUP ARCHIVE\nAccount Number: ${accountNo}\nGenerated: ${new Date().toISOString()}\nVersion: v6.5.0\nTotal Borrowers: ${people.length}\nTotal Transactions: ${transactions.length}`
      );

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 }
      });

      const zipName = `financialfree_${accountNo}_hardware_backup_${dateStr}.zip`;
      const saved = await saveFileToHardware(
        zipBlob,
        zipName,
        'Universal Hardware Archive (.zip)',
        'application/zip',
        'zip'
      );

      if (saved) {
        const nowIso = new Date().toISOString();
        setLastHardwareBackup(nowIso);
        localStorage.setItem('financialfree_last_hardware_backup', nowIso);
        showToast(
          `Universal Hardware Bundle saved for Account ${accountNo}!`,
          'success'
        );
        playReturnMoneySound();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to export universal hardware bundle', 'error');
    } finally {
      setIsExportingBundle(false);
    }
  };

  // Individual JSON export
  const handleExportJsonOnly = async () => {
    setExportingFormat('json');
    try {
      const backup = await getLedgerData();
      const dateStr = new Date().toISOString().split('T')[0];
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json'
      });
      await saveFileToHardware(
        blob,
        `financialfree_${accountNo}_${dateStr}.json`,
        'JSON Database',
        'application/json',
        'json'
      );
      showToast('JSON database saved to hardware storage!', 'success');
      playReturnMoneySound();
    } catch (err: any) {
      showToast(err.message || 'Failed to export JSON', 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  // Individual CSV export
  const handleExportCsvOnly = async () => {
    setExportingFormat('csv');
    try {
      const backup = await getLedgerData();
      const dateStr = new Date().toISOString().split('T')[0];
      const csvContent = generateFullLedgerCSV({
        people: backup.people || [],
        transactions: backup.transactions || [],
        currencyCode: 'INR',
        currencySymbol: '₹'
      });
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      await saveFileToHardware(
        blob,
        `financialfree_${accountNo}_${dateStr}.csv`,
        'CSV Spreadsheet',
        'text/csv',
        'csv'
      );
      showToast('CSV spreadsheet saved to hardware storage!', 'success');
      playReturnMoneySound();
    } catch (err: any) {
      showToast(err.message || 'Failed to export CSV', 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  // Individual PDF export
  const handleExportPdfOnly = async () => {
    setExportingFormat('pdf');
    try {
      const backup = await getLedgerData();
      const dateStr = new Date().toISOString().split('T')[0];
      const transactions = backup.transactions || [];
      const totalGiven = transactions
        .filter(t => t.transaction_type === 'given')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const totalReturned = transactions
        .filter(t => t.transaction_type === 'returned')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);

      const pdfDoc = buildReportsPdfDoc(transactions, `ACCOUNT ${accountNo} AUDIT`, {
        given: totalGiven,
        returned: totalReturned,
        net: totalGiven - totalReturned,
        totalCount: transactions.length,
        periodLabel: `Account ${accountNo} Audit (${dateStr})`
      });
      const blob = pdfDoc.output('blob');
      await saveFileToHardware(
        blob,
        `financialfree_${accountNo}_${dateStr}.pdf`,
        'PDF Statement',
        'application/pdf',
        'pdf'
      );
      showToast('PDF audit statement saved to hardware storage!', 'success');
      playReturnMoneySound();
    } catch (err: any) {
      showToast(err.message || 'Failed to export PDF', 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <LiquidGlassCard
      variant="primary"
      glowColor="rgba(37, 99, 235, 0.25)"
      className="space-y-5 border border-blue-500/30 shadow-xl p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200/50 dark:border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-teal-400 p-0.5 shadow-lg shadow-blue-500/25 flex items-center justify-center shrink-0">
            <div className="w-full h-full rounded-2xl bg-slate-900 flex items-center justify-center text-blue-400">
              <Cloud size={24} className="animate-pulse" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                Drive Backup & Account Folder Vault
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 flex items-center gap-1">
                <Sparkles size={10} /> 2-Step Account Vault
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Step 1: Verify your signed-in Account Number. Step 2: Create a Drive file or dedicated backup folder for your data.
            </p>
          </div>
        </div>
      </div>

      {/* Step 1: Signed-in Account & Unique Account Number */}
      <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center shrink-0">
            1
          </div>
          <div>
            <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
              <span>Step 1: Active Account</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                <CheckCircle2 size={10} />
                {isAuthenticated ? user?.email || 'Signed In' : 'Local Session'}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 mt-0.5">
              <Hash size={12} className="text-blue-500" />
              <span>Account Number:</span>
              <strong className="font-mono text-blue-700 dark:text-blue-300">{accountNo}</strong>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(accountNo);
            setCopiedAccountNo(true);
            showToast(`Copied Account Number ${accountNo}`, 'success');
            setTimeout(() => setCopiedAccountNo(false), 1800);
          }}
          className="px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-blue-500/25 text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
        >
          {copiedAccountNo ? <Check size={12} /> : <Copy size={12} />}
          <span>{copiedAccountNo ? 'Copied' : 'Copy Account No.'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* STEP 2A: GOOGLE DRIVE BACKUP FILE */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 flex items-center justify-center">
                <Cloud size={16} />
              </div>
              <span className="text-xs font-black text-slate-900 dark:text-white">
                Step 2A: Google Drive Backup File
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black border bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
              Account Linked
            </span>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Generate a Drive-compatible JSON backup file tagged with your unique Account Number ({accountNo}) and open Google Drive to store it cleanly.
          </p>

          <div className="p-3 rounded-xl bg-white/70 dark:bg-white/5 border border-slate-200/60 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                One-Click Drive File
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                {lastDriveBackup ? new Date(lastDriveBackup).toLocaleDateString() : 'JSON Archive'}
              </span>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCreateGoogleDriveFile}
                disabled={isDriveSaving}
                className="flex-1 px-3 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-black shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDriveSaving ? (
                  <RefreshCw size={13} className="animate-spin" />
                ) : (
                  <Download size={13} />
                )}
                <span>{isDriveSaving ? 'Generating...' : 'Create Drive File'}</span>
              </button>
              <a
                href="https://drive.google.com/drive/u/0/my-drive"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
              >
                <span>Open Drive</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </div>

          {/* Step 2B: Create Named Folder & Save All Data */}
          <div className="p-3 rounded-xl bg-white/70 dark:bg-white/5 border border-slate-200/60 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <FolderPlus size={14} className="text-indigo-500" />
                <span>Step 2B: Create Folder & Save Data</span>
              </span>
              <span className="text-[10px] text-slate-400">JSON + CSV + PDF</span>
            </div>
            <input
              type="text"
              value={folderNameInput}
              onChange={e => setFolderNameInput(e.target.value)}
              placeholder={`FinancialFree_${accountNo}_${todayStr}`}
              className="w-full px-3 py-2 rounded-xl liquid-glass-secondary border border-slate-200/80 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-white glass-input"
            />
            <button
              type="button"
              onClick={handleCreateFolderAndSaveData}
              disabled={isCreatingFolder}
              className="w-full px-3 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-black shadow-md shadow-indigo-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isCreatingFolder ? (
                <RefreshCw size={13} className="animate-spin" />
              ) : (
                <FolderPlus size={13} />
              )}
              <span>
                {isCreatingFolder ? 'Creating Folder & Saving...' : 'Create Folder & Save All Data'}
              </span>
            </button>
          </div>
        </div>

        {/* SECTION 2: UNIVERSAL HARDWARE STORAGE FILE EXPORT */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-teal-500/15 text-teal-500 flex items-center justify-center">
                <HardDrive size={16} />
              </div>
              <span className="text-xs font-black text-slate-900 dark:text-white">
                Universal Hardware Storage Export
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30">
              Direct Disk Write
            </span>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Write your data directly to hardware storage using the File System Access API. Exports a complete bundle containing a universal JSON database, CSV spreadsheet, and PDF statement.
          </p>

          <button
            type="button"
            onClick={handleSaveUniversalHardwareBundle}
            disabled={isExportingBundle}
            className="w-full px-4 py-3 rounded-xl bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-700 hover:from-teal-500 hover:to-emerald-500 text-white text-xs font-black shadow-lg shadow-teal-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isExportingBundle ? (
              <RefreshCw size={15} className="animate-spin" />
            ) : (
              <FolderArchive size={15} />
            )}
            <span>
              {isExportingBundle
                ? 'Packaging Hardware Bundle...'
                : 'Save Universal Hardware Bundle (JSON + CSV + PDF)'}
            </span>
          </button>

          <div className="space-y-1.5 pt-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Or Save Individual Formats Directly
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleExportJsonOnly}
                disabled={!!exportingFormat || isExportingBundle}
                className="px-2.5 py-2 rounded-xl bg-white/70 dark:bg-white/5 hover:bg-blue-500/15 border border-slate-200/60 dark:border-white/10 text-xs font-bold text-slate-800 dark:text-slate-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <FileCode size={14} className="text-blue-500" />
                <span className="text-[11px]">JSON DB</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsvOnly}
                disabled={!!exportingFormat || isExportingBundle}
                className="px-2.5 py-2 rounded-xl bg-white/70 dark:bg-white/5 hover:bg-emerald-500/15 border border-slate-200/60 dark:border-white/10 text-xs font-bold text-slate-800 dark:text-slate-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet size={14} className="text-emerald-500" />
                <span className="text-[11px]">CSV Sheet</span>
              </button>

              <button
                type="button"
                onClick={handleExportPdfOnly}
                disabled={!!exportingFormat || isExportingBundle}
                className="px-2.5 py-2 rounded-xl bg-white/70 dark:bg-white/5 hover:bg-rose-500/15 border border-slate-200/60 dark:border-white/10 text-xs font-bold text-slate-800 dark:text-slate-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <FileText size={14} className="text-rose-500" />
                <span className="text-[11px]">PDF Report</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/40 dark:border-white/5">
            <span>Last Hardware Export:</span>
            <strong className="text-slate-700 dark:text-slate-200 font-mono">
              {lastHardwareBackup ? new Date(lastHardwareBackup).toLocaleDateString() : 'Ready'}
            </strong>
          </div>
        </div>
      </div>
    </LiquidGlassCard>
  );
};
