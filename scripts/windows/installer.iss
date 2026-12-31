; Build with ISCC /DAppVersion=... /DSourceDir=... /DOutputDir=...
#define ProductId "app.iloader.native.community"
#define InstallPath "{localappdata}\Programs\iloader-native"

[Setup]
AppId={#ProductId}
AppName=iloader-native
AppVersion={#AppVersion}
AppPublisher=iloader-native
AppPublisherURL=https://github.com/hinextxx/iloader-native
AppUpdatesURL=https://github.com/hinextxx/iloader-native/releases
VersionInfoVersion={#AppVersion}.0
VersionInfoProductVersion={#AppVersion}.0
VersionInfoProductTextVersion={#AppVersion}
VersionInfoTextVersion={#AppVersion}
VersionInfoProductName=iloader-native
OutputDir={#OutputDir}
OutputBaseFilename=iloader-native-{#AppVersion}-windows-x64
SetupIconFile={#SourceDir}\nsh\icon.ico
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DefaultDirName={#InstallPath}
UsePreviousAppDir=no
DisableDirPage=yes
DisableProgramGroupPage=yes
UninstallDisplayName=iloader-native
UninstallDisplayIcon={app}\iloader-native.exe
RestartApplications=no
WizardStyle=modern
Compression=lzma2/fast
SolidCompression=yes

[Files]
; Keep the ZIP layout. Inno tracks each file it writes for uninstallation.
Source: "{#SourceDir}\iloader-native.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceDir}\LICENSE*"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceDir}\nsh\*"; DestDir: "{app}\nsh"; Excludes: ".msi-owner"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{userprograms}\iloader-native"; Filename: "{app}\iloader-native.exe"; WorkingDir: "{app}"; AppUserModelID: "{#ProductId}"

[Code]
const
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#ProductId}_is1';
  ReparsePoint = $400; // Win32 FILE_ATTRIBUTE_REPARSE_POINT

function IsLink(const Path: String): Boolean;
var
  Entry: TFindRec;
begin
  Result := False;
  if FindFirst(Path, Entry) then begin
    Result := (Entry.Attributes and ReparsePoint) <> 0;
    FindClose(Entry);
  end;
end;

// Match the file set accepted by the NSH update guard. Do not follow
// junctions or adopt content from a portable copy or another installer.
function KnownTree(const Root, Prefix: String): Boolean;
var
  Entry: TFindRec;
  Relative: String;
begin
  Result := False;
  if not FindFirst(Root + Prefix + '*', Entry) then Exit;
  try
    repeat
      if (Entry.Name <> '.') and (Entry.Name <> '..') then begin
        if (Entry.Attributes and ReparsePoint) <> 0 then Exit;
        Relative := Prefix + Lowercase(Entry.Name);
        if (Entry.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then begin
          if (Relative <> 'nsh') and (Relative <> 'nsh\assets') and
             (Relative <> 'nsh\assets\src') then Exit;
          if not KnownTree(Root, Relative + '\') then Exit;
        end else if (Relative <> 'iloader-native.exe') and
                    (Relative <> 'license') and (Relative <> 'license-branding') and
                    (Relative <> 'license-shadcn') and (Relative <> 'nsh\app.json') and
                    (Relative <> 'nsh\icon.ico') and (Relative <> 'nsh\bundle.nshc') and
                    (Relative <> 'nsh\assets\nsh-updater.json') and
                    (Relative <> 'nsh\assets\src\iloader.svg') and
                    (Relative <> 'unins000.exe') and (Relative <> 'unins000.dat') and
                    (Relative <> 'unins000.msg') then Exit;
      end;
    until not FindNext(Entry);
    Result := True;
  finally
    FindClose(Entry);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Dir, Root, Link, Value, Text: String;
  Bytes: AnsiString;
begin
  Result := 'Install iloader-native in its dedicated per-user folder.';
  Dir := ExpandConstant('{#InstallPath}');
  if CompareText(Dir, ExpandConstant('{app}')) <> 0 then Exit;
  Root := AddBackslash(Dir);
  Link := ExpandConstant('{userprograms}\iloader-native.lnk');
  Result := 'The destination is not a clean iloader-native installation. ' +
            'Keep other applications and files outside this folder.';
  if IsLink(ExtractFileDir(Dir)) or IsLink(Dir) or IsLink(Link) then Exit;
  if not RegKeyExists(HKCU, UninstallKey) then begin
    if not FileOrDirExists(Dir) and not FileOrDirExists(Link) then Result := '';
    Exit;
  end;
  if not RegQueryStringValue(HKCU, UninstallKey, 'InstallLocation', Value) then Exit;
  if CompareText(AddBackslash(Value), Root) <> 0 then Exit;
  if not RegQueryStringValue(HKCU, UninstallKey, 'UninstallString', Value) then Exit;
  if CompareText(Value, '"' + Root + 'unins000.exe"') <> 0 then Exit;
  if not KnownTree(Root, '') then Exit;
  if not FileExists(Root + 'iloader-native.exe') or
     not FileExists(Root + 'nsh\assets\nsh-updater.json') then Exit;
  if not LoadStringFromFile(Root + 'nsh\app.json', Bytes) then Exit;
  Text := Utf8Decode(Bytes);
  StringChangeEx(Text, ' ', '', True);
  if Pos('"id":"{#ProductId}"', Text) = 0 then Exit;
  if not FileExists(Root + 'unins000.exe') or not FileExists(Root + 'unins000.dat') then Exit;
  Result := '';
end;
