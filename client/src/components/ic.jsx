// Iconos de la aplicación: Tabler Icons (https://tabler.io/icons), trazo fino y esquinas redondeadas.
// Se exportan con los nombres que usa la app para no tocar cada pantalla.
// (Las piezas y perfiles usan sus propios dibujos de sección: IconoPieza.jsx)
import {
  IconAlertOctagon, IconAlertTriangle, IconPackages, IconBuilding, IconCalendarEvent, IconCamera, IconCheck, IconCircleCheck,
  IconChevronDown, IconChevronLeft, IconChevronRight, IconCircle, IconClock, IconCloudDownload, IconCopy, IconCornerDownRight,
  IconDatabase, IconDatabaseExport, IconDownload, IconExternalLink, IconEye, IconEyeOff, IconFileDownload, IconFileText, IconFlag,
  IconHammer, IconServer, IconHelmet, IconHome, IconPhoto, IconInbox, IconInfoCircle, IconKey, IconStack2, IconTemplate, IconListCheck,
  IconPlaylistAdd, IconLogin, IconLogout, IconMap, IconMapPin, IconMinus, IconDevices, IconMoon, IconDots, IconNavigation, IconPackage,
  IconPackageImport, IconPaperclip, IconWritingSign, IconPencil, IconPhone, IconPlayerPlay, IconPlus, IconRefresh, IconRotate, IconRoute,
  IconShieldCheck, IconAdjustmentsHorizontal, IconBuildingStore, IconSun, IconTrash, IconTruck, IconUserPlus, IconUser, IconUsers,
  IconWifiOff, IconX, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconLayoutDashboard, IconChecklist, IconSettings,
  IconBell, IconHelp, IconMenu2, IconUsersGroup, IconUserShield,
} from '@tabler/icons-react';

const TRAZO = 1.75;
/** Adapta un icono de Tabler a la forma de uso de la app (size, strokeWidth, className, style) */
const t = (T) => {
  const C = ({ strokeWidth, size = 24, ...p }) => <T size={size} stroke={strokeWidth ? Math.min(strokeWidth, 2.2) * 0.85 : TRAZO} {...p} />;
  C.displayName = T.displayName;
  return C;
};

export const AlertOctagon = t(IconAlertOctagon);
export const AlertTriangle = t(IconAlertTriangle);
export const Boxes = t(IconPackages);
export const Building2 = t(IconBuilding);
export const CalendarDays = t(IconCalendarEvent);
export const Camera = t(IconCamera);
export const Check = t(IconCheck);
export const CheckCircle2 = t(IconCircleCheck);
export const ChevronDown = t(IconChevronDown);
export const ChevronLeft = t(IconChevronLeft);
export const ChevronRight = t(IconChevronRight);
export const Circle = t(IconCircle);
export const Clock = t(IconClock);
export const CloudDownload = t(IconCloudDownload);
export const Copy = t(IconCopy);
export const CornerDownRight = t(IconCornerDownRight);
export const Database = t(IconDatabase);
export const DatabaseBackup = t(IconDatabaseExport);
export const Download = t(IconDownload);
export const ExternalLink = t(IconExternalLink);
export const Eye = t(IconEye);
export const EyeOff = t(IconEyeOff);
export const FileDown = t(IconFileDownload);
export const FileText = t(IconFileText);
export const Flag = t(IconFlag);
export const Hammer = t(IconHammer);
export const HardDrive = t(IconServer);
export const HardHat = t(IconUsersGroup);
export const Home = t(IconHome);
export const Image = t(IconPhoto);
export const Inbox = t(IconInbox);
export const Info = t(IconInfoCircle);
export const KeyRound = t(IconKey);
export const Layers = t(IconStack2);
export const LayoutTemplate = t(IconTemplate);
export const ListChecks = t(IconListCheck);
export const ListPlus = t(IconPlaylistAdd);
export const LogIn = t(IconLogin);
export const LogOut = t(IconLogout);
export const Map = t(IconMap);
export const MapPin = t(IconMapPin);
export const Minus = t(IconMinus);
export const MonitorSmartphone = t(IconDevices);
export const Moon = t(IconMoon);
export const MoreHorizontal = t(IconDots);
export const Navigation = t(IconNavigation);
export const Package = t(IconPackage);
export const PackagePlus = t(IconPackageImport);
export const Paperclip = t(IconPaperclip);
export const PenLine = t(IconWritingSign);
export const Pencil = t(IconPencil);
export const Phone = t(IconPhone);
export const PlayCircle = t(IconPlayerPlay);
export const Plus = t(IconPlus);
export const RefreshCw = t(IconRefresh);
export const RotateCcw = t(IconRotate);
export const Route = t(IconRoute);
export const ShieldCheck = t(IconShieldCheck);
export const SlidersHorizontal = t(IconAdjustmentsHorizontal);
export const Store = t(IconBuildingStore);
export const Sun = t(IconSun);
export const Trash2 = t(IconTrash);
export const Truck = t(IconTruck);
export const UserPlus = t(IconUserPlus);
export const UserRound = t(IconUser);
export const Users = t(IconUsers);
export const UsuariosIco = t(IconUserShield);
export const WifiOff = t(IconWifiOff);
export const X = t(IconX);
// Menú
export const PanelCerrar = t(IconLayoutSidebarLeftCollapse);
export const PanelAbrir = t(IconLayoutSidebarLeftExpand);
export const Tablero = t(IconLayoutDashboard);
export const Checklist = t(IconChecklist);
export const Ajustes = t(IconSettings);
export const Campana = t(IconBell);
export const Ayuda = t(IconHelp);
export const Menu = t(IconMenu2);
