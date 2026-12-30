import React, { useState, useMemo, useEffect } from 'react';
import { User, PageId, NetworkTreeNode } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { databaseService, formatReferralCode, resolveGlobalPositionNumber, globalPositionLetterFromNumber, LEVEL_COMMISSION_RATES, getAccessibleLocalLayerCount } from '../../services/db/databaseService';
import { sameUserIdentity, formatLocalPositionLabel, formatLocalOwnerLabel, formatGlobalPositionCode, formatGlobalPositionLabel } from '../../services/db/positioning';
import { 
  Users, 
  UserCheck, 
  UserX, 
  UserPlus, 
  Search, 
  Filter, 
  Clock, 
  ShieldCheck, 
  ChevronDown, 
  ChevronRight, 
  ChevronUp,
  Layers, 
  Award, 
  TrendingUp, 
  DollarSign, 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Share2, 
  Info, 
  ArrowLeft,
  ArrowRight,
  GitBranch,
  Network,
  Maximize2,
  Lock,
  ExternalLink,
  ChevronLeft,
  Copy,
  Check,
  Link2
} from 'lucide-react';

interface UserNetworkPageProps {
  user: User;
  onNavigate: (page: PageId) => void;
}

export const UserNetworkPage: React.FC<UserNetworkPageProps> = ({ user, onNavigate }) => {
  const { t, language } = useLanguage();
  const isRtl = language === 'fa';
  const ownerLabel = isRtl ? 'مالک' : 'Owner';
  const ownerPositionLabel = formatLocalOwnerLabel(isRtl);
  const formatLocal = (number: number, letter?: string) => formatLocalPositionLabel(number, letter, isRtl);
  const formatGlobal = (letter?: string, number?: number) => formatGlobalPositionLabel(letter, number, isRtl);
  const formatGlobalCode = (letter?: string, number?: number) => formatGlobalPositionCode(letter, number);
  const relationshipLabel = (rel: 'root' | 'direct' | 'indirect' | 'unknown') =>
    rel === 'root'
      ? ownerLabel
      : rel === 'direct'
        ? (isRtl ? 'مستقیم' : 'Direct')
        : rel === 'indirect'
          ? (isRtl ? 'غیرمستقیم' : 'Indirect')
          : (isRtl ? 'نامشخص' : 'Unknown');

  const [dbTick, setDbTick] = useState(0);

  useEffect(() => {
    const handleDbUpdate = () => {
      setDbTick(prev => prev + 1);
    };
    window.addEventListener('tgex_database_updated', handleDbUpdate);
    window.addEventListener('tgex_db_updated', handleDbUpdate);
    return () => {
      window.removeEventListener('tgex_database_updated', handleDbUpdate);
      window.removeEventListener('tgex_db_updated', handleDbUpdate);
    };
  }, []);

  const relationalData = useMemo(() => {
    return databaseService.getUserRelationalData(user.id || user.email);
  }, [user.id, user.email, dbTick]);
  
  const totalNet = relationalData ? relationalData.totalNetworkCount : (user.totalNetworkCount ?? 0);
  const activeNet = relationalData ? relationalData.activeNetworkCount : (user.activeNetworkCount ?? 0);
  const inactiveNet = relationalData ? relationalData.inactiveNetworkCount : Math.max(0, totalNet - activeNet);
  const directNet = relationalData ? relationalData.directReferralsCount : (user.directReferralsCount ?? 0);
  const indirectNet = relationalData ? relationalData.indirectReferralsCount : Math.max(0, totalNet - directNet);
  const activityRate = totalNet > 0 ? ((activeNet / totalNet) * 100).toFixed(1) : '0';

  const userReferralCode = formatReferralCode(user.referralCode || relationalData?.user?.referralCode || user.id || 'DX-482917');

  const referralLink = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://tgex.online';
    return `${origin}/signup?ref=${encodeURIComponent(userReferralCode)}`;
  }, [userReferralCode]);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const copyLink = (text: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    } catch {
      fallbackCopy(text);
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const copyToClipboard = (text: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {
          fallbackCopy(text);
        });
      } else {
        fallbackCopy(text);
      }
    } catch {
      fallbackCopy(text);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const fallbackCopy = (text: string) => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      textArea.style.left = '-9999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
    } catch (e) {
      console.warn('Clipboard fallback error:', e);
    }
  };

  const activeUser = {
    ...user,
    fullName: user.fullName || relationalData?.user?.fullName || user.email?.split('@')[0] || (isRtl ? 'کاربر گرامی' : 'Valued User'),
    username: user.username || relationalData?.user?.username || user.email?.split('@')[0] || 'user',
    referralCode: userReferralCode,
    totalNetworkCount: totalNet,
    activeNetworkCount: activeNet,
    inactiveNetworkCount: inactiveNet,
    directReferralsCount: directNet,
    indirectReferralsCount: indirectNet,
    totalEarningsUsdt: relationalData ? relationalData.totalEarningsUsdt : (user.totalEarningsUsdt ?? 0),
    currentMonthEarningsUsdt: relationalData ? relationalData.currentMonthEarningsUsdt : (user.currentMonthEarningsUsdt ?? 0),
    networkProfitUsdt: relationalData ? relationalData.networkProfitUsdt : (user.networkProfitUsdt ?? 0),
    networkVolumeUsdt: relationalData ? relationalData.networkVolumeUsdt : (user.networkVolumeUsdt ?? 0),
    rankName: relationalData?.user?.rank || user.rankName || (isRtl ? 'عضو جدید (New Member)' : 'New Member'),
    networkLevel: relationalData?.user?.level || user.networkLevel || (isRtl ? 'سطح ۱ (Level A)' : 'Level A'),
    sponsorName: relationalData?.sponsorUser?.fullName || relationalData?.user?.sponsorName || user.sponsorName || '—',
  };

  // The logged-in viewer's authoritative DB record — used as a fallback when the
  // session `user` object is missing relationship fields.
  const myDbUser = useMemo(
    () => databaseService.getUserById(user.id || user.email),
    [user.id, user.email, dbTick]
  );

  // GLOBAL POSITION of the viewer (their seat in the whole Tgex Academy Hybrid System),
  // surfaced SEPARATELY from any Local Network depth.
  const myGlobalPosNumber = resolveGlobalPositionNumber({
    globalPosition: (relationalData?.user as any)?.globalPosition || myDbUser?.globalPosition || (user as any).globalPosition,
    placementDepth: (relationalData?.user as any)?.placementDepth ?? myDbUser?.placementDepth,
    placementStatus: (relationalData?.user as any)?.placementStatus ?? myDbUser?.placementStatus,
    level: relationalData?.user?.level || myDbUser?.level || user.networkLevel,
    levelLetter: myDbUser?.levelLetter
  } as any);
  const myGlobalPosLetter = myGlobalPosNumber > 0 ? globalPositionLetterFromNumber(myGlobalPosNumber) : '';
  const isMyPlacementPending =
    (((relationalData?.user as any)?.placementStatus ?? myDbUser?.placementStatus) === 'PENDING_PLACEMENT');
  
  const myRankName = relationalData?.user?.rank || myDbUser?.rank || user.rankName || (isRtl ? 'عضو جدید (New Member)' : 'New Member');
  const myLevelName = ownerPositionLabel;
  // Rank-accessible local layers (Starter 3, Stager 5, Trainer 10, Advisor 15,
  // Guide+ 20). Every visualization below shows only these layers; inaccessible
  // layers are never rendered as rows or hidden nodes.
  const accessibleLayerCount = useMemo(
    () => getAccessibleLocalLayerCount(myRankName, myDbUser?.id || user.id, myDbUser?.email || user.email),
    [myRankName, myDbUser?.id, myDbUser?.email, user.id, user.email, dbTick]
  );

  const sponsorDisplay = useMemo(() => {
    const sponsorKey =
      relationalData?.user?.sponsorId || myDbUser?.sponsorId || user.sponsorId;
    const sponsorUser =
      relationalData?.sponsorUser ||
      (sponsorKey ? databaseService.getUserById(sponsorKey) : undefined);
    if (sponsorUser) {
      return {
        name: sponsorUser.fullName,
        username: sponsorUser.username,
        rank: sponsorUser.rank,
        level: sponsorUser.level,
        id: sponsorUser.id,
        globalPosition: sponsorUser.globalPosition as string | undefined,
        placementDepth: sponsorUser.placementDepth,
        placementStatus: sponsorUser.placementStatus
      };
    }
    return {
      name: user.sponsorName || '—',
      username: '—',
      rank: '—',
      level: '—',
      placementDepth: null,
      placementStatus: undefined,
      id: sponsorKey || '—',
      globalPosition: undefined as string | undefined
    };
  }, [relationalData, myDbUser, user.sponsorName, user.sponsorId]);

  // The sponsor above the viewer is NOT part of the viewer's Local Network.
  // We surface their GLOBAL POSITION (their seat in the whole Tgex Academy Hybrid
  // System) — a concept fully separate from the viewer's Local Network depths.
  const topUplineNode = useMemo<NetworkTreeNode | null>(() => {
    const sid = sponsorDisplay.id;
    if (!sid || sid === '—' || sid === activeUser.id) return null;
    const globalPosNumber = resolveGlobalPositionNumber({
      globalPosition: sponsorDisplay.globalPosition,
      level: sponsorDisplay.level,
      placementDepth: sponsorDisplay.placementDepth,
      placementStatus: sponsorDisplay.placementStatus
    } as any);
    const globalPosLetter = globalPosNumber > 0 ? globalPositionLetterFromNumber(globalPosNumber) : '';
    return {
      id: sid,
      name: sponsorDisplay.name,
      username: sponsorDisplay.username,
      rank: sponsorDisplay.rank,
      levelLetter: globalPosLetter || 'A',
      levelNumber: globalPosNumber,
      globalPosition: globalPosLetter || undefined,
      globalPositionNumber: globalPosNumber > 0 ? globalPosNumber : undefined,
      status: 'active',
      networkSize: 0,
      directCount: 0,
      networkVolumeUsdt: 0,
      networkProfitUsdt: 0,
      sponsorName: '—',
      sponsorId: '—',
      placementId: '—',
      placementSide: 'left',
      joinedDate: '',
      children: []
    };
  }, [sponsorDisplay, activeUser.id]);

  const placementDisplay = useMemo(() => {
    if (relationalData?.placementUser) {
      return {
        matrixNodeCode: relationalData.user?.placementParentId || user.placementParentId || 'TX-NODE-1001',
        parentName: relationalData.placementUser.fullName,
        parentUsername: relationalData.placementUser.username,
        side: relationalData.user?.placementSide === 'left' ? 'شاخه چپ (Left Branch)' : 'شاخه راست (Right Branch)',
        treeDepth: 2,
        description: isRtl 
          ? 'حساب کاربری شما مستقیماً در ساختار درختی شبکه آکادمی تیجکس متصل و تثبیت شده است.' 
          : 'Your account is positioned within the Tgex Academy tree network structure.'
      };
    }
    return {
      matrixNodeCode: user.placementParentId || '—',
      parentName: '—',
      parentUsername: '—',
      side: relationalData?.user?.placementSide === 'left'
        ? (isRtl ? 'شاخه چپ (Left Branch)' : 'Left Branch')
        : relationalData?.user?.placementSide === 'right'
          ? (isRtl ? 'شاخه راست (Right Branch)' : 'Right Branch')
          : '—',
      treeDepth: 1,
      description: isRtl 
        ? 'حساب کاربری شما مستقیماً در ساختار درختی شبکه آکادمی تیجکس متصل و تثبیت شده است.' 
        : 'Your account is positioned within the Tgex Academy tree network structure.'
    };
  }, [relationalData, user.placementParentId, isRtl]);

  const networkTreeRoot = useMemo(() => {
    return databaseService.buildNetworkTree(user.id || user.email);
  }, [user.id, user.email, dbTick]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLevelFilter, setSelectedLevelFilter] = useState<string>('all');
  const [selectedRankFilter, setSelectedRankFilter] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  
  // Selected node for inspection drawer
  const [selectedNode, setSelectedNode] = useState<NetworkTreeNode | null>(() => databaseService.buildNetworkTree(user.id || user.email));
  
  // Tree Zoom Level state
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  // Layered view shows only rank-accessible local layers; empty accessible
  // layers render a placeholder line so the structure stays connected.
  const [matrixView, setMatrixView] = useState<'layers' | 'tree'>('layers');
  
  // Viewer-relative referral attribution comes from the shared backend resolver
  // (`buildNetworkTree` -> `resolveReferralAttribution`). It is independent of
  // both Local and Global positioning.
  const getNodeRelationship = (node: NetworkTreeNode): 'root' | 'direct' | 'indirect' | 'unknown' => {
    if (node.referralStatus === 'owner' || sameUserIdentity(node.id, networkTreeRoot.id)) {
      return 'root';
    }
    if (node.referralStatus === 'direct') return 'direct';
    if (node.referralStatus === 'indirect') return 'indirect';
    return 'unknown';
  };

  // Flatten tree for list/search filtering
  const flattenTree = (node: NetworkTreeNode): NetworkTreeNode[] => {
    let list: NetworkTreeNode[] = [node];
    if (node.children) {
      for (const child of node.children) {
        list = list.concat(flattenTree(child));
      }
    }
    return list;
  };

  // Prune the tree at the viewer's rank-accessible layer boundary. The owner
  // remains the root of their own network (outside the matrix) and is never a
  // member row; deeper inaccessible layers are removed from every view.
  const visibleTreeRoot = useMemo(() => {
    const prune = (node: NetworkTreeNode): NetworkTreeNode | null => {
      const isOwnerNode = sameUserIdentity(node.id, networkTreeRoot.id);
      if (!isOwnerNode && (!node.levelNumber || node.levelNumber < 1 || node.levelNumber > accessibleLayerCount)) {
        return null;
      }
      const children = (node.children || [])
        .map(prune)
        .filter((child): child is NetworkTreeNode => Boolean(child));
      return { ...node, children };
    };
    return prune(networkTreeRoot) || networkTreeRoot;
  }, [networkTreeRoot, accessibleLayerCount]);

  const allNetworkNodes = useMemo(() => {
    return flattenTree(visibleTreeRoot);
  }, [visibleTreeRoot]);

  useEffect(() => {
    setSelectedNode((prev) => {
      if (!prev) return prev;
      if (sameUserIdentity(prev.id, networkTreeRoot.id)) return prev;
      if (prev.levelNumber >= 1 && prev.levelNumber <= accessibleLayerCount) return prev;
      return null;
    });
    if (selectedLevelFilter !== 'all') {
      const allowed = new Set(
        Array.from({ length: accessibleLayerCount }, (_, i) => globalPositionLetterFromNumber(i + 1))
      );
      if (!allowed.has(selectedLevelFilter)) setSelectedLevelFilter('all');
    }
  }, [accessibleLayerCount, networkTreeRoot.id, selectedLevelFilter]);

  // Layered matrix data: rows are ONLY the viewer-relative rank-accessible
  // local layers. The owner is shown separately as owner of their personal
  // network and is NEVER a row or member of the matrix. Each row's commission
  // layer matches its local layer (A1 = 1/20 .. up to the accessible layer).
  const matrixLayers = useMemo(() => {
    const byLayer = new Map<number, NetworkTreeNode[]>();
    for (const node of allNetworkNodes) {
      if (sameUserIdentity(node.id, networkTreeRoot.id)) continue;
      if (!node.levelNumber || node.levelNumber <= 0) continue;
      if (node.levelNumber > accessibleLayerCount) continue;
      const localLevel = Math.min(Math.max(node.levelNumber, 1), accessibleLayerCount);
      if (!byLayer.has(localLevel)) byLayer.set(localLevel, []);
      byLayer.get(localLevel)!.push(node);
    }
    return Array.from({ length: accessibleLayerCount }, (_, i) => {
      const localLevel = i + 1;
      const commissionLevel = localLevel;
      const rate = LEVEL_COMMISSION_RATES.find(r => r.levelNumber === commissionLevel)?.rate ?? 0;
      return {
        localLevel,
        letter: globalPositionLetterFromNumber(localLevel),
        commissionLevel,
        commissionLetter: globalPositionLetterFromNumber(commissionLevel),
        rate,
        members: byLayer.get(localLevel) || []
      };
    });
  }, [allNetworkNodes, networkTreeRoot.id, accessibleLayerCount]);

  // Expanded nodes set for tree and mobile list
  const [expandedNodeIds, setExpandedNodeIds] = useState<Set<string>>(
    new Set(allNetworkNodes.map(n => n.id))
  );

  const toggleNodeExpansion = (id: string) => {
    setExpandedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const expandAllNodes = () => {
    setExpandedNodeIds(new Set(allNetworkNodes.map(n => n.id)));
  };

  const collapseAllNodes = () => {
    setExpandedNodeIds(new Set([networkTreeRoot.id]));
  };

  // Filtered members list
  const filteredNodes = useMemo(() => {
    return allNetworkNodes.filter((item) => {
      // The owner is shown separately as owner of their personal network and
      // is never listed as one of their own network members.
      if (sameUserIdentity(item.id, networkTreeRoot.id)) return false;
      if (!item.levelNumber || item.levelNumber < 1 || item.levelNumber > accessibleLayerCount) return false;
      const matchesSearch = 
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.placementId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.sponsorName.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesLevel = selectedLevelFilter === 'all' || item.levelLetter === selectedLevelFilter;
      const matchesRank = selectedRankFilter === 'all' || item.rank.includes(selectedRankFilter);
      const matchesStatus = selectedStatusFilter === 'all' || item.status === selectedStatusFilter;

      return matchesSearch && matchesLevel && matchesRank && matchesStatus;
    });
  }, [allNetworkNodes, networkTreeRoot.id, accessibleLayerCount, searchQuery, selectedLevelFilter, selectedRankFilter, selectedStatusFilter]);

  // Render the sponsor (upline) as the TOP node of the live network graph
  const renderUplineNode = (node: NetworkTreeNode) => (
    <div className="flex flex-col items-center flex-shrink-0">
      <div className="relative p-3.5 sm:p-4 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-950/60 to-slate-950 shadow-xl w-64 sm:w-72 text-right backdrop-blur-md">
        <div className="flex items-center justify-between pb-2 border-b border-white/10">
          <span className="px-2 py-0.5 rounded-lg bg-amber-500/25 text-amber-300 font-mono text-[10px] font-bold">
            {node.globalPosition
              ? formatGlobal(node.globalPosition, node.globalPositionNumber)
              : (isRtl ? 'ریشه (Root)' : 'Root')}
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-500/20 text-amber-200 border border-amber-500/30">
            {isRtl ? 'بالادستی شما (Top)' : 'Your Upline (Top)'}
          </span>
        </div>
        <div className="py-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-white text-xs sm:text-sm font-mono truncate">@{node.username}</span>
            <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold border border-amber-500/30 truncate max-w-[110px]">
              {node.rank}
            </span>
          </div>
          <div className="text-[10px] text-slate-400 truncate">{node.name}</div>
        </div>
      </div>
    </div>
  );

  // Render a single tree node recursively
  const renderTreeNode = (node: NetworkTreeNode, depth = 0) => {
    const isExpanded = expandedNodeIds.has(node.id);
    const hasChildren = node.children && node.children.length > 0;
    const isSelected = selectedNode?.id === node.id;
    const relationship = getNodeRelationship(node);

    return (
      <div key={node.id} className="flex flex-col items-center flex-shrink-0">
        {/* The Node Card */}
        <div
          onClick={() => setSelectedNode(node)}
          className={`relative p-3.5 sm:p-4 rounded-2xl border transition-all cursor-pointer select-none text-right flex flex-col justify-between w-64 sm:w-72 backdrop-blur-md shadow-xl ${
            isSelected
              ? 'bg-blue-900/80 border-blue-400 ring-2 ring-blue-500/50 shadow-blue-500/30'
              : node.status === 'active'
              ? 'bg-slate-900/90 hover:bg-slate-800/95 border-white/15 hover:border-blue-500/40'
              : 'bg-slate-950/80 border-rose-500/20 opacity-80'
          }`}
        >
          {/* Top Row: Level Pill & Direct / Indirect Badge */}
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <div className="flex items-center gap-1.5 flex-wrap">
              {relationship === 'root' ? (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/25 text-amber-200 font-mono text-[10px] font-bold border border-amber-500/35">
                  {ownerPositionLabel}
                </span>
              ) : (
                <span
                  className="px-2 py-0.5 rounded-lg bg-blue-500/25 text-blue-300 font-mono text-[10px] font-bold"
                  title={isRtl ? 'لایه محلی (نسبی به شما)' : 'Local layer (relative to you)'}
                >
                  {formatLocal(node.levelNumber, node.levelLetter)}
                </span>
              )}
              {node.globalPosition && (
                <span
                  className="px-2 py-0.5 rounded-lg bg-slate-700/40 text-slate-300 font-mono text-[10px] font-bold"
                  title={isRtl ? 'جایگاه سراسری در کل سیستم' : 'Global Position in the whole system'}
                >
                  {formatGlobal(node.globalPosition, node.globalPositionNumber)}
                </span>
              )}
              {relationship === 'direct' && (
                <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {t('dash.network.rel_direct')}
                </span>
              )}
              {relationship === 'indirect' && (
                <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  {t('dash.network.rel_indirect')}
                </span>
              )}
              {relationship === 'unknown' && (
                <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-slate-600/30 text-slate-300 border border-slate-500/40">
                  {isRtl ? 'نامشخص' : 'Unknown'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${node.status === 'active' ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`}></span>
              <span className={`text-[10px] font-bold ${node.status === 'active' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {node.status === 'active' ? t('dash.network.status_active') : t('dash.network.status_inactive')}
              </span>
            </div>
          </div>

          {/* Middle Info */}
          <div className="py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-black text-white text-xs sm:text-sm font-mono truncate">
                @{node.username}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold border border-amber-500/30 truncate max-w-[110px]">
                {node.rank}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-400 truncate">{node.name}</span>
              {relationship === 'indirect' && (
                <span className="text-slate-400 text-[9px] truncate max-w-[110px]">
                  {t('common.sponsor')}: {node.sponsorName}
                </span>
              )}
            </div>
          </div>

          {/* Bottom Stats Metric */}
          <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2 text-[11px] text-slate-300">
            <div>
              <span className="text-slate-400">{t('dash.network.members_count')}: </span>
              <strong className="text-white font-mono">{node.networkSize} {isRtl ? 'کاربر' : 'Users'}</strong>
            </div>
            <div className={isRtl ? 'text-left' : 'text-right'} dir="ltr">
              <span className="text-slate-400">{t('dash.network.table.volume')}: </span>
              <strong className="text-emerald-400 font-mono">${node.networkVolumeUsdt.toLocaleString()} USDT</strong>
            </div>
          </div>

          {/* Expand/Collapse Child Trigger Button */}
          {hasChildren && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleNodeExpansion(node.id);
              }}
              className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-slate-800 border border-blue-500/50 hover:bg-blue-600 text-white flex items-center justify-center text-xs font-bold transition shadow-lg z-10"
            >
              {isExpanded ? '−' : '+'}
            </button>
          )}
        </div>

        {/* Tree Branch Connector & Sub-branches */}
        {hasChildren && isExpanded && (
          <div className="flex flex-col items-center w-full mt-4">
            {/* Vertical connector from parent */}
            <div className="w-0.5 h-6 bg-blue-500/50"></div>

            {/* Horizontal distribution line if multiple children */}
            {node.children!.length > 1 && (
              <div className="w-full max-w-[92%] h-0.5 bg-blue-500/50 relative"></div>
            )}

            {/* Children grid */}
            <div className="flex items-start justify-center gap-6 sm:gap-10 pt-4 flex-nowrap">
              {node.children!.map((child) => (
                <div key={child.id} className="relative flex flex-col items-center flex-shrink-0">
                  {/* Vertical connector down to child */}
                  <div className="w-0.5 h-4 bg-blue-500/50 -mt-4 mb-2"></div>
                  {renderTreeNode(child, depth + 1)}
                </div>
              ))}
            </div>
          </div>
        )}

        {!hasChildren && depth === 0 && (
          <div className="flex flex-col items-center pt-3 text-center">
            <div className="w-0.5 h-6 bg-slate-700/60 mb-2"></div>
            <div className="p-4 rounded-2xl bg-slate-900/60 border border-dashed border-white/15 max-w-sm text-xs text-slate-400 space-y-1">
              <span className="font-bold text-slate-300 block">
                {isRtl ? 'در حال حاضر هیچ کاربری به شبکه شما متصل نشده است' : 'No downline members connected yet'}
              </span>
              <p className="text-[11px] text-slate-500">
                {isRtl ? 'با اشتراک‌گذاری کد معرف خود، کاربران ثبت‌نامی مستقیماً در زیرمجموعه درختی شما قرار خواهند گرفت.' : 'Share your referral code to grow your network.'}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  };

  /** Layered matrix view: only rank-accessible local layers are rows; empty
   *  accessible layers are a placeholder line so members stay visually connected.
   *  The owner is displayed separately as owner of their personal network. */
  const renderLayeredMatrix = () => (
    <div className="flex flex-col items-center w-full">
      {/* You — owner of your OWN local network (never a commission layer) */}
      <div className="px-5 py-3 rounded-2xl bg-blue-600/20 border-2 border-blue-400/60 shadow-xl text-center min-w-[260px]">
        <div className="text-[10px] font-bold text-blue-300 font-mono">
          {isRtl ? 'شما مالک شبکه محلی خود هستید' : 'YOU own your local network'}
        </div>
        <div className="text-sm font-black text-white mt-1 truncate">@{networkTreeRoot.username}</div>
        <div className="text-[10px] text-slate-400 truncate">{networkTreeRoot.name}</div>
        <div className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/30 font-mono text-[10px] font-bold">
          {ownerPositionLabel}
        </div>
        {myGlobalPosLetter && (
          <div className="text-[9px] text-slate-300 font-mono mt-1">
            {formatGlobal(myGlobalPosLetter, myGlobalPosNumber)}
          </div>
        )}
      </div>

      {matrixLayers.map(({ localLevel, letter, commissionLevel, commissionLetter, rate, members }) => {
        return (
          <div key={localLevel} className="flex flex-col items-center w-full">
            <div className="w-0.5 h-7 bg-blue-500/40"></div>

            {/* Layer header */}
            <div className="flex flex-wrap items-center justify-center gap-2 mb-2">
              <span className="px-2.5 py-1 rounded-lg bg-blue-500/20 text-blue-200 font-mono text-[10px] font-bold border border-blue-500/30">
                {formatLocal(localLevel, letter)}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-300 font-mono text-[10px] font-bold border border-emerald-500/25" dir="ltr">
                {rate}% {isRtl ? `پورسانت لایه ${commissionLetter} ${commissionLevel}` : `commission · layer ${commissionLetter} ${commissionLevel}`}
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                {members.length} {isRtl ? 'عضو' : 'members'}
              </span>
            </div>

            {members.length === 0 ? (
              /* Empty layer: a simple placeholder line that keeps the chain down */
              <div className="w-[46%] flex flex-col items-center py-1">
                <div className="w-full border-t-2 border-dashed border-slate-600/60"></div>
                <span className="text-[9px] text-slate-500 mt-1">
                  {isRtl ? 'این لایه خالی است — خط اتصال به لایه‌های پایین‌تر ادامه دارد' : 'Empty layer — connector continues to deeper layers'}
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center w-full">
                {members.length > 1 && (
                  <div className="w-[70%] h-0.5 bg-blue-500/40 mb-3"></div>
                )}
                <div className="flex flex-wrap items-stretch justify-center gap-3 w-full px-2">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => setSelectedNode(m)}
                      className={`w-52 p-3 rounded-xl border text-right cursor-pointer transition-all backdrop-blur-md ${
                        selectedNode?.id === m.id
                          ? 'bg-blue-900/80 border-blue-400 ring-2 ring-blue-500/50'
                          : m.status === 'active'
                          ? 'bg-slate-900/90 hover:bg-slate-800 border-white/15 hover:border-blue-500/40'
                          : 'bg-slate-950/80 border-rose-500/25 opacity-80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-white/10">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${m.status === 'active' ? 'bg-emerald-400' : 'bg-rose-400'}`}></span>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold font-mono border ${
                          getNodeRelationship(m) === 'direct'
                            ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/25'
                            : getNodeRelationship(m) === 'indirect'
                              ? 'bg-purple-500/15 text-purple-200 border-purple-500/25'
                              : 'bg-slate-600/30 text-slate-300 border-slate-500/40'
                        }`}>
                          {relationshipLabel(getNodeRelationship(m))}
                        </span>
                      </div>
                      <div className="py-1.5">
                        <div className="text-xs font-black text-white truncate">@{m.username}</div>
                        <div className="text-[10px] text-slate-400 truncate">{m.name}</div>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-200 font-mono font-bold">
                            {formatLocal(m.levelNumber, m.levelLetter)}
                          </span>
                          {m.globalPosition && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-700/40 text-slate-300 font-mono font-bold">
                              {formatGlobal(m.globalPosition, m.globalPositionNumber)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-white/10 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>{m.directCount} {isRtl ? 'مستقیم' : 'direct'}</span>
                        <span dir="ltr">${m.networkVolumeUsdt.toLocaleString()}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* End of the rank-accessible layer window */}
      <div className="w-0.5 h-7 bg-blue-500/30"></div>
      <div className="px-4 py-2 rounded-xl bg-slate-900/70 border border-dashed border-white/15 text-[10px] text-slate-400">
        {isRtl
          ? `پایان لایه‌های قابل مشاهده (${accessibleLayerCount.toLocaleString('fa-IR')} لایه بر اساس رتبه فعلی)`
          : `End of visible layers (${accessibleLayerCount} based on your current rank)`}
      </div>
    </div>
  );


  return (
    <div className={`space-y-8 py-6 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full min-w-0 overflow-hidden text-slate-200 ${isRtl ? 'font-vazir' : ''}`} dir={isRtl ? 'rtl' : 'ltr'}>
      
      {/* PAGE BREADCRUMB & HEADER */}
      <div className="border-b border-white/10 pb-6">
        <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
          <button onClick={() => onNavigate('dashboard')} className="hover:text-white transition cursor-pointer">{t('dash.network.breadcrumb')}</button>
          {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          <span className="text-blue-400 font-bold">{t('dash.sidebar.network')}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-3">
          <GitBranch className="w-7 h-7 text-blue-400 shrink-0" />
          <span>{t('dash.network.page_title')}</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          {t('dash.network.page_desc')}
        </p>
        <p className="text-[11px] sm:text-xs text-blue-300/80 mt-1.5 font-mono">
          {isRtl
            ? `نمایش لایه‌های ۱ تا ${accessibleLayerCount.toLocaleString('fa-IR')} بر اساس رتبه فعلی شما`
            : `Showing layers 1–${accessibleLayerCount} based on your current rank`}
        </p>
      </div>

      {isMyPlacementPending && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-amber-100 text-xs sm:text-sm leading-6">
          <span className="w-2 h-2 rounded-full bg-amber-400 mt-2 shrink-0" />
          <span>
            {isRtl
              ? 'جایگاه کمیسیون‌دهی شما توسط فرد بالادستی در حال تعیین است. پس از تعیین جایگاه، ساختار شبکه و وضعیت کمیسیون شما به‌روزرسانی خواهد شد.'
              : 'Your commission seat is being assigned by your sponsor. Once the placement is confirmed, your network structure and commission status will be updated.'}
          </span>
        </div>
      )}

      {/* 5 TOP SUMMARY KPI METRIC CARDS - Fully Responsive Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4 w-full min-w-0">
        
        <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/60 border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="truncate">{t('dash.network.stats.total')}</span>
            <Users className="w-4 h-4 text-blue-400 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white font-mono truncate">
            {activeUser.totalNetworkCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}
          </div>
          <div className="text-[10px] text-blue-400 font-mono truncate">
            {t('dash.network.stats.network_size_hint')}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/60 border border-cyan-500/20 space-y-2 min-w-0">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="truncate">{t('dash.network.rel_direct')}</span>
            <UserPlus className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-cyan-400 font-mono truncate">
            {activeUser.directReferralsCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}
          </div>
          <div className="text-[10px] text-cyan-400/80 truncate">
            {t('dash.network.stats.direct_hint')}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/60 border border-purple-500/20 space-y-2 min-w-0">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="truncate">{t('dash.network.stats.indirect')}</span>
            <Network className="w-4 h-4 text-purple-400 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-purple-400 font-mono truncate">
            {(activeUser.totalNetworkCount - activeUser.directReferralsCount).toLocaleString(isRtl ? 'fa-IR' : 'en-US')}
          </div>
          <div className="text-[10px] text-purple-300/80 truncate">
            {t('dash.network.stats.indirect_hint')}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/60 border border-emerald-500/20 space-y-2 min-w-0">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="truncate">{t('dash.network.stats.active')}</span>
            <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono truncate">
            {activeUser.activeNetworkCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}
          </div>
          <div className="text-[10px] text-emerald-400/80 font-mono truncate">
            {t('dash.network.stats.active_hint').replace('{rate}', activityRate)}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/60 border border-white/10 space-y-2 min-w-0 col-span-2 sm:col-span-1 md:col-span-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="truncate">{t('dash.network.stats.inactive')}</span>
            <UserX className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-300 font-mono truncate">
            {activeUser.inactiveNetworkCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}
          </div>
          <div className="text-[10px] text-slate-500 truncate">
            {t('dash.network.stats.inactive_hint')}
          </div>
        </div>

      </div>

      {/* SPONSOR & REFERRAL CONNECTION CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full min-w-0">
        
        {/* SPONSOR CARD */}
        <div className="p-6 rounded-3xl bg-gradient-to-br from-slate-900/90 to-slate-950 border border-blue-500/20 space-y-4 shadow-xl min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold font-mono shrink-0">
                SP
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">{t('dash.network.sponsor.title')}</h3>
                <span className="text-[11px] text-slate-400 truncate block">{t('dash.network.sponsor.desc')}</span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold shrink-0">
              {t('dash.network.sponsor.active')}
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t('dash.network.sponsor.name')}</span>
              <span className="font-bold text-white truncate">{sponsorDisplay.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t('dash.network.sponsor.username')}</span>
              <span className="font-mono text-blue-400 font-bold truncate">@{sponsorDisplay.username}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t('dash.network.sponsor.rank')}</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-bold border border-amber-500/20">
                {sponsorDisplay.rank}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t('dash.network.sponsor.level')}</span>
              <span className="font-mono text-white">{sponsorDisplay.level}</span>
            </div>
          </div>
        </div>

        {/* YOUR REFERRAL & CONNECTION SUMMARY CARD */}
        <div className="p-6 rounded-3xl bg-gradient-to-br from-slate-900/90 via-slate-900/95 to-slate-950 border border-cyan-500/30 space-y-4 shadow-xl min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-cyan-600/20 text-cyan-400 border border-cyan-500/30 flex items-center justify-center font-bold font-mono shrink-0">
                REF
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">{isRtl ? 'کد معرف اختصاصی شما' : 'Your Referral Code'}</h3>
                <span className="text-[11px] text-slate-400 truncate block">{isRtl ? 'مشخصات اختصاصی دعوت شما' : 'Your exclusive referral details'}</span>
              </div>
            </div>
            {isMyPlacementPending ? (
              <span className="px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/25 text-xs font-bold shrink-0">
                {isRtl ? 'در انتظار تأیید جایگاه' : 'Awaiting placement'}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-xs font-bold font-mono shrink-0">
                {activeUser.referralCode}
              </span>
            )}
          </div>

          {isMyPlacementPending ? (
            <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/25 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <Clock className="w-4 h-4" />
                <span>{isRtl ? 'کد معرف شما هنوز فعال نشده است' : 'Your referral code is not active yet'}</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                {isRtl
                  ? 'حساب شما در انتظار تعیین جایگاه توسط اسپانسر (یا مدیریت) است. بلافاصله پس از تأیید جایگاه، کد معرف و لینک دعوت اختصاصی شما در همین بخش فعال می‌شود.'
                  : 'Your account is waiting for its sponsor (or an admin) to assign your network seat. As soon as the placement is confirmed, your referral code and invite link activate right here.'}
              </p>
            </div>
          ) : (
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/5 space-y-3.5 text-xs">
            {/* Direct Referral Code Row with Copy Button */}
            <div className="space-y-1.5 min-w-0">
              <span className="text-slate-400 text-[11px] block">{isRtl ? 'کد معرف اختصاصی شما:' : 'Your Referral Code:'}</span>
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  readOnly
                  value={activeUser.referralCode}
                  dir="ltr"
                  className="w-full min-w-0 bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono font-bold text-emerald-400 focus:outline-none truncate"
                />
                <button
                  type="button"
                  onClick={() => copyToClipboard(activeUser.referralCode)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 border border-white/10 transition cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-300" />}
                  <span>{copiedCode ? (isRtl ? 'کپی شد' : 'Copied') : (isRtl ? 'کپی کد' : 'Copy Code')}</span>
                </button>
              </div>
            </div>

            {/* Referral Link Row with Copy + Open Signup */}
            <div className="space-y-1.5 min-w-0">
              <span className="text-slate-400 text-[11px] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                {isRtl ? 'لینک دعوت اختصاصی شما:' : 'Your Referral Link:'}
              </span>
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  readOnly
                  value={referralLink}
                  dir="ltr"
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-[11px] font-mono font-semibold text-cyan-300 focus:outline-none truncate"
                />
                <button
                  type="button"
                  onClick={() => copyLink(referralLink)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 border border-white/10 transition cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-300" />}
                  <span>{copiedLink ? (isRtl ? 'کپی شد' : 'Copied') : (isRtl ? 'کپی لینک' : 'Copy Link')}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-slate-500 leading-relaxed">
                  {isRtl
                    ? 'با باز کردن این لینک، صفحه ثبت‌نام با کد معرف شما به‌صورت خودکار پر می‌شود.'
                    : 'Opening this link takes new users to signup with your referral code pre-filled.'}
                </span>
                <a
                  href={referralLink}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/25 text-[11px] font-bold transition shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'باز کردن صفحه ثبت‌نام' : 'Open Signup Page'}</span>
                </a>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/5">
              <span className="text-slate-400">{isRtl ? 'تعداد افراد دعوت‌شده مستقیم:' : 'Direct Referrals Count:'}</span>
              <span className="font-bold text-cyan-300 font-mono">{activeUser.directReferralsCount} {isRtl ? 'نفر' : 'Users'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{isRtl ? 'جایگاه سراسری:' : 'Global Position:'}</span>
              <span className="font-mono text-white font-bold">
                {myGlobalPosLetter ? formatGlobalCode(myGlobalPosLetter, myGlobalPosNumber) : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{isRtl ? 'رتبه سازمانی شما:' : 'Your Organizational Rank:'}</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-bold border border-amber-500/20 truncate max-w-[60%]">
                {myRankName}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{isRtl ? 'جایگاه محلی:' : 'Local Position:'}</span>
              <span className="font-mono text-white font-bold">{myLevelName}</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-white/5">
              {isRtl 
                ? 'کلیه کاربرانی که با کد معرف شما ثبت‌نام نمایند، به طور مستقیم و خودکار در ساختار زیرمجموعه شما قرار می‌گیرند.'
                : 'All users registered with your referral code are automatically connected directly under your hierarchy tree.'}
            </p>
          </div>
          )}
        </div>

      </div>

      {/* CLARIFICATION CALLOUT BANNER */}
      <div className="p-4 rounded-2xl bg-blue-950/40 border border-blue-500/30 text-xs text-blue-200 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="text-white block font-bold mb-0.5">
            {isRtl ? 'سیستم یکپارچه معرفی و اتصالات درختی آکادمی:' : 'Academy Unified Referral and Network Placement System:'}
          </strong>
          {isRtl 
            ? 'در سیستم آکادمی تیجکس، کلیه اتصالات بر اساس کد معرف (Referral Code) سازماندهی می‌شوند. وقتی کاربری را به پلتفرم دعوت می‌کنید، او مستقیماً در زیرمجموعه شما قرار می‌گیرد و پورسانت‌های ماتریس و پاداش‌های ارتقاء رتبه به صورت خودکار محاسبه و واریز می‌گردد.'
            : 'In Tgex Academy, all network connections are unified based on your Referral Code. When you invite new users, they are automatically placed under your tier in the hierarchy, with commissions and leadership pool shares calculated automatically.'}
        </div>
      </div>

      {/* SEARCH & FILTERS BAR */}
      <div className="p-5 rounded-3xl bg-slate-900/60 border border-white/10 space-y-4">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          
          {/* Search Input */}
          <div className="relative w-full md:w-80">
            <input
              type="text"
              placeholder={isRtl ? 'جستجوی نام، نام‌کاربری یا شناسه/کد معرف...' : 'Search name, username or referral ID...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full bg-slate-950 border border-white/10 rounded-xl ${isRtl ? 'px-3.5 pr-10' : 'px-3.5 pl-10'} py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500`}
            />
            <Search className={`w-4 h-4 text-slate-500 absolute ${isRtl ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2`} />
          </div>

          {/* Filter Selects */}
          <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
            
            {/* Level Filter */}
            <select
              value={selectedLevelFilter}
              onChange={(e) => setSelectedLevelFilter(e.target.value)}
              className="bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="all">{t('dash.network.all_levels')}</option>
              {Array.from({ length: accessibleLayerCount }, (_, i) => {
                const n = i + 1;
                const letter = globalPositionLetterFromNumber(n);
                return (
                  <option key={letter} value={letter}>
                    {formatLocal(n, letter)}
                  </option>
                );
              })}
            </select>

            {/* Rank Filter */}
            <select
              value={selectedRankFilter}
              onChange={(e) => setSelectedRankFilter(e.target.value)}
              className="bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="all">{t('dash.network.all_ranks')}</option>
              <option value="عضو">{isRtl ? 'عضو رسمی' : 'Official Member'}</option>
              <option value="برنزی">{isRtl ? 'برنزی (Bronze)' : 'Bronze Member'}</option>
              <option value="نقره‌ای">{isRtl ? 'نقره‌ای (Silver)' : 'Silver Member'}</option>
              <option value="طلایی">{isRtl ? 'طلایی (Gold)' : 'Gold Member'}</option>
              <option value="الماس">{isRtl ? 'الماس (Diamond)' : 'Diamond Leader'}</option>
            </select>

            {/* Status Filter */}
            <select
              value={selectedStatusFilter}
              onChange={(e) => setSelectedStatusFilter(e.target.value)}
              className="bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="all">{t('dash.network.all_statuses')}</option>
              <option value="active">{isRtl ? 'فقط فعال‌ها' : 'Active Only'}</option>
              <option value="inactive">{isRtl ? 'غیرفعال‌ها' : 'Inactive Only'}</option>
            </select>

            {(searchQuery || selectedLevelFilter !== 'all' || selectedRankFilter !== 'all' || selectedStatusFilter !== 'all') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSelectedLevelFilter('all');
                  setSelectedRankFilter('all');
                  setSelectedStatusFilter('all');
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs whitespace-nowrap transition"
              >
                {isRtl ? 'پاک‌سازی فیلترها' : 'Clear Filters'}
              </button>
            )}

          </div>

        </div>
      </div>

      {/* INTERACTIVE TREE CANVAS CONTAINER (Google Sheets / Infinite Canvas Style) */}
      <div className="hidden md:block p-6 rounded-3xl bg-slate-950/95 border border-white/15 relative overflow-hidden shadow-2xl">
        
        {/* Tree Control Bar */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-4">
          <div className="flex items-center gap-3">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-400 animate-ping"></span>
            <span className="font-bold text-sm text-white">
              {isRtl ? 'نمای گرافیکی زنده شبکه' : 'Live Network Graphical View'}
            </span>
            <span className="text-xs text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-md font-mono">
              Zoom: {Math.round(zoomLevel * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={expandAllNodes}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10 text-xs font-bold transition flex items-center gap-1.5"
            >
              <ChevronDown className="w-3.5 h-3.5 text-blue-400" />
              <span>{isRtl ? 'گسترش همه' : 'Expand All'}</span>
            </button>
            <button
              onClick={collapseAllNodes}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10 text-xs font-bold transition flex items-center gap-1.5"
            >
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
              <span>{isRtl ? 'بستن لایه‌ها' : 'Collapse Layers'}</span>
            </button>

            <div className="h-4 w-px bg-white/10 mx-1"></div>

            <div className="flex rounded-xl bg-slate-950 p-1 border border-white/10 text-xs">
              <button
                onClick={() => setMatrixView('layers')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${matrixView === 'layers' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                {isRtl ? 'نمای لایه‌ای' : 'Layer View'}
              </button>
              <button
                onClick={() => setMatrixView('tree')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${matrixView === 'tree' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                {isRtl ? 'نمای درختی' : 'Tree View'}
              </button>
            </div>

            <button
              onClick={() => setZoomLevel((prev) => Math.min(Number((prev + 0.1).toFixed(1)), 1.5))}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10 transition"
              title="بزرگ‌نمایی (+)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoomLevel((prev) => Math.max(Number((prev - 0.1).toFixed(1)), 0.5))}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10 transition"
              title="کوچک‌نمایی (-)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoomLevel(1)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10 text-xs font-mono font-bold transition flex items-center gap-1"
              title="بازنشانی اندازه (100%)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>100%</span>
            </button>
          </div>
        </div>

        {/* Scrollable Canvas Container */}
        <div className="overflow-auto max-h-[720px] min-h-[520px] rounded-2xl bg-gradient-to-b from-[#03060c] to-[#080d1a] border border-white/5 p-4 custom-scrollbar">
          <div 
            className="min-w-[1950px] min-h-[650px] p-8 flex items-start justify-center"
            style={{ 
              transform: `scale(${zoomLevel})`, 
              transformOrigin: 'top center',
              transition: 'transform 0.15s ease-out'
            }}
          >
            {matrixView === 'layers' ? (
              renderLayeredMatrix()
            ) : topUplineNode ? (
              <div className="flex flex-col items-center">
                {renderUplineNode(topUplineNode)}
                <div className="w-0.5 h-6 bg-amber-500/50"></div>
                {renderTreeNode(visibleTreeRoot)}
              </div>
            ) : (
              renderTreeNode(visibleTreeRoot)
            )}
          </div>
        </div>

      </div>

      {/* MOBILE / RESPONSIVE EXPANDABLE CARDS & SEARCH RESULTS LIST */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">
              {searchQuery || selectedLevelFilter !== 'all' || selectedRankFilter !== 'all' || selectedStatusFilter !== 'all'
                ? `نتایج جستجو و فیلتر (${filteredNodes.length} کاربر)`
                : 'فهرست تعاملی اعضای شبکه (Expandable List)'}
            </h3>
            <p className="text-xs text-slate-400">نمایش بهینه ساختار سلسله‌مراتبی با کارت‌های بازشونده</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-200 border border-amber-500/30 flex items-center justify-center font-black text-sm font-mono shrink-0">
              {(networkTreeRoot.username || networkTreeRoot.name || '?')[0].toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono text-amber-300/80">
                {isRtl
                  ? 'شما مالک شبکه محلی خود هستید (خارج از ماتریس ۲۰ لایه)'
                  : 'You own your local network (outside the 20-layer matrix)'}
              </div>
              <div className="text-xs font-bold text-white font-mono truncate">@{networkTreeRoot.username} <span className="text-slate-400 font-sans">· {networkTreeRoot.name}</span></div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/30 font-mono text-[11px] font-bold shrink-0">
            {ownerPositionLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredNodes.map((member) => {
            const memberRel = getNodeRelationship(member);
            return (
              <div
                key={member.id}
                onClick={() => setSelectedNode(member)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-3 ${
                  selectedNode?.id === member.id
                    ? 'bg-blue-950/80 border-blue-400 ring-1 ring-blue-400 shadow-lg shadow-blue-500/10'
                    : 'bg-slate-900/70 hover:bg-slate-800/80 border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-300 border border-blue-500/20 flex items-center justify-center font-black text-sm font-mono flex-shrink-0">
                      {(member.username || member.name || '?')[0].toUpperCase()}
                    </div>
                    <div>
                      <h4 className="font-bold text-white text-xs sm:text-sm font-mono">@{member.username}</h4>
                      <span className="text-[10px] text-slate-400 block truncate">{member.name}</span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      member.status === 'active' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                    }`}>
                      {member.status === 'active' ? 'فعال' : 'غیرفعال'}
                    </span>
                    {memberRel === 'root' ? (
                      <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                        {ownerLabel}
                      </span>
                    ) : memberRel === 'direct' ? (
                      <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {isRtl ? 'مستقیم — توسط شما دعوت شده' : 'Direct — invited by you'}
                      </span>
                    ) : memberRel === 'indirect' ? (
                      <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {isRtl ? 'غیرمستقیم' : 'Indirect'}
                      </span>
                    ) : (
                      <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-slate-600/30 text-slate-300 border border-slate-500/40">
                        {isRtl ? 'نامشخص (اطلاعات معرف موجود نیست)' : 'Unknown (referral data unavailable)'}
                      </span>
                    )}
                  </div>
                </div>

                {memberRel !== 'root' && (
                  <div className="text-[10px] text-slate-400 bg-slate-950/60 px-2.5 py-1 rounded-lg border border-white/5 flex items-center justify-between gap-2">
                    <span>{isRtl ? 'اسپانسر / معرف واقعی:' : 'Actual sponsor / referrer:'}</span>
                    <strong className="text-slate-200 font-mono truncate">
                      {member.referrerUsername || member.sponsorUsername
                        ? `@${member.referrerUsername || member.sponsorUsername}${member.referrerName || member.sponsorName ? ` (${member.referrerName || member.sponsorName})` : ''}`
                        : member.referrerId || member.sponsorId || (isRtl ? 'نامشخص' : 'Unknown')}
                    </strong>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/5 text-[10px]">
                  <div>
                    <span className="text-slate-500 block">{memberRel === 'root' ? (isRtl ? 'نقش:' : 'Role:') : (isRtl ? 'جایگاه محلی:' : 'Local position:')}</span>
                    <span className="font-bold text-blue-400 font-mono">
                      {memberRel === 'root' ? ownerPositionLabel : formatLocal(member.levelNumber, member.levelLetter)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{isRtl ? 'جایگاه سراسری:' : 'Global Position:'}</span>
                    <span className="font-bold text-slate-200 font-mono">
                      {member.globalPosition ? formatGlobalCode(member.globalPosition, member.globalPositionNumber) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{isRtl ? 'رتبه:' : 'Rank:'}</span>
                    <span className="font-bold text-amber-300 truncate block">{member.rank}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{isRtl ? 'اعضای تیم:' : 'Team members:'}</span>
                    <span className="font-mono text-white font-bold">{member.networkSize}</span>
                  </div>
                </div>

                <div className="flex flex-wrap justify-between items-center gap-2 pt-2 border-t border-white/5 text-[10px] text-slate-400 font-mono">
                  <span>{isRtl ? 'شناسه:' : 'ID:'} {member.id}</span>
                  <span className="text-emerald-400 font-bold">
                    {isRtl ? 'درآمد:' : 'Earnings:'} ${(member.earningsUsdt ?? 0).toLocaleString()} USDT
                  </span>
                  <span className="text-slate-500">${member.networkVolumeUsdt.toLocaleString()} {isRtl ? 'حجم شبکه' : 'network volume'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* INSPECTED NODE DETAILS DRAWER / MODAL */}
      {selectedNode && (() => {
        const selectedRel = getNodeRelationship(selectedNode);
        return (
          <div className="p-6 rounded-3xl bg-slate-900/95 border border-blue-500/40 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white font-bold text-base font-mono shadow-md shadow-blue-500/20 flex-shrink-0">
                  {(selectedNode.username || selectedNode.name || '?')[0].toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-black text-white font-mono">@{selectedNode.username}</h3>
                    <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 text-[10px] font-mono font-bold">
                      {selectedRel === 'root'
                        ? ownerPositionLabel
                        : (isRtl
                          ? `${formatLocal(selectedNode.levelNumber, selectedNode.levelLetter)} (نسبی به شما)`
                          : `${formatLocal(selectedNode.levelNumber, selectedNode.levelLetter)} (relative to you)`)}
                    </span>
                    {selectedNode.globalPosition && (
                      <span className="px-2 py-0.5 rounded bg-slate-700/40 text-slate-300 text-[10px] font-mono font-bold">
                        {formatGlobal(selectedNode.globalPosition, selectedNode.globalPositionNumber)}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                      {selectedNode.rank}
                    </span>
                    {selectedRel === 'direct' ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {t('dash.network.rel_direct')}
                      </span>
                    ) : selectedRel === 'indirect' ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {t('dash.network.rel_indirect')}
                      </span>
                    ) : selectedRel === 'unknown' ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-600/30 text-slate-300 border border-slate-500/40">
                        {isRtl ? 'نامشخص' : 'Unknown'}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-xs text-slate-400">{selectedNode.name} • {isRtl ? 'شناسه:' : 'User ID:'} <span className="font-mono">{selectedNode.id}</span></span>
                </div>
              </div>

              <button
                onClick={() => setSelectedNode(null)}
                className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-xl bg-slate-800 border border-white/10 transition"
              >
                {t('dash.network.close_inspector')}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
                <span className="text-slate-500 text-[10px]">{isRtl ? 'وضعیت فعالیت:' : 'Activity Status:'}</span>
                <div className={`font-bold flex items-center gap-1.5 ${selectedNode.status === 'active' ? 'text-emerald-400' : 'text-rose-400'}`}>
                  <span className={`w-2 h-2 rounded-full ${selectedNode.status === 'active' ? 'bg-emerald-400' : 'bg-rose-400'}`}></span>
                  {selectedNode.status === 'active' ? (isRtl ? 'فعال در کپی ترید' : 'Active Trading') : (isRtl ? 'غیرفعال' : 'Inactive')}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
                <span className="text-slate-500 text-[10px]">{isRtl ? 'مجموع اعضای زیرشبکه:' : 'Total Sub-network:'}</span>
                <div className="text-base font-black text-white font-mono">{selectedNode.networkSize.toLocaleString(isRtl ? 'fa-IR' : 'en-US')} {isRtl ? 'کاربر' : 'Users'}</div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
                <span className="text-slate-500 text-[10px]">{isRtl ? 'حجم کل معاملات تیمی:' : 'Total Team Volume:'}</span>
                <div className="text-base font-black text-emerald-400 font-mono" dir="ltr">
                  ${selectedNode.networkVolumeUsdt.toLocaleString()} USDT
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
                <span className="text-slate-500 text-[10px]">{isRtl ? 'اسپانسر / معرف واقعی:' : 'Actual Sponsor / Referrer:'}</span>
                <div className="font-bold text-white truncate font-mono">
                  {selectedNode.referrerUsername || selectedNode.sponsorUsername
                    ? `@${selectedNode.referrerUsername || selectedNode.sponsorUsername}`
                    : selectedNode.referrerId || selectedNode.sponsorId || (isRtl ? 'نامشخص' : 'Unknown')}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {selectedNode.referrerName || selectedNode.sponsorName || '—'}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
                <span className="text-slate-500 text-[10px]">{isRtl ? 'درآمد کاربر:' : 'Member Earnings:'}</span>
                <div className="font-bold text-emerald-400 font-mono" dir="ltr">
                  ${(selectedNode.earningsUsdt ?? 0).toLocaleString()} USDT
                </div>
              </div>
            </div>

            {selectedRel === 'indirect' ? (
              <div className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/30 text-[11px] text-purple-200 leading-relaxed">
                <strong>{isRtl ? 'توجه ساختاری:' : 'Structural Note:'}</strong> {isRtl 
                  ? `این کاربر توسط «${selectedNode.referrerUsername ? `@${selectedNode.referrerUsername}` : (selectedNode.referrerName || selectedNode.sponsorName || 'نامشخص')}» به شبکه دعوت شده است و توسط شما دعوت نشده؛ با این حال در شبکه شخصی شما در ${formatLocal(selectedNode.levelNumber, selectedNode.levelLetter)} قرار دارد و پورسانت لایه‌ای معاملات تیمی آن (بر اساس همین عمق محلی، مستقل از جایگاه سراسری) به حساب شما منظور می‌گردد.`
                  : `This user was invited by "${selectedNode.referrerUsername ? `@${selectedNode.referrerUsername}` : (selectedNode.referrerName || selectedNode.sponsorName || 'Unknown')}" and not directly by you; however, they sit at ${formatLocal(selectedNode.levelNumber, selectedNode.levelLetter)} in your personal network, and their team trading commissions (based on that local depth, independent of Global Position) accrue to your account.`}
              </div>
            ) : selectedRel === 'direct' ? (
              <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-[11px] text-emerald-200 leading-relaxed">
                <strong>{isRtl ? 'معرفی مستقیم:' : 'Direct Referral:'}</strong> {isRtl 
                  ? 'شما معرف واقعی این کاربر هستید؛ پاداش مستقیم و کارمزد معاملات لایه‌ای آن به حساب شما منظور می‌گردد.'
                  : 'You are the recorded referrer of this user; direct rewards and tiered trading commissions accrue to your account.'}
              </div>
            ) : selectedRel === 'unknown' ? (
              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-[11px] text-slate-300 leading-relaxed">
                <strong>{isRtl ? 'وضعیت معرفی:' : 'Referral Attribution:'}</strong> {isRtl
                  ? 'اطلاعات معرف واقعی این کاربر در دیتابیس ثبت نشده یا قابل تشخیص نیست؛ بنابراین وضعیت مستقیم/غیرمستقیم نامشخص نمایش داده می‌شود.'
                  : 'The actual referrer for this user is missing or unresolved in the database, so direct/indirect status is shown as unknown.'}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-blue-950/40 border border-blue-500/30 text-[11px] text-blue-200 leading-relaxed">
                <strong>{isRtl ? 'شما مالک شبکه محلی خود هستید:' : 'You own your local network:'}</strong> {isRtl 
                  ? 'این حساب مالک شبکه محلی شخصی شماست و خارج از ماتریس ۲۰ لایه قرار دارد؛ کارمزد لایه‌های قابل مشاهده زیرمجموعه بر اساس رتبه فعلی به این حساب مرتبط می‌شود.'
                  : 'This account owns your personal local network and sits outside the 20-layer matrix; commissions from your rank-accessible downline layers accrue to this account.'}
              </div>
            )}
          </div>
        );
      })()}

      {/* SECURITY & DATA PRIVACY ASSURANCE */}
      <div className={`p-5 rounded-3xl bg-slate-950 border border-emerald-500/20 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400 ${isRtl ? 'text-right' : 'text-left'}`}>
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-emerald-400 flex-shrink-0" />
          <div className="leading-relaxed">
            <strong className="text-white block font-bold">
              {isRtl ? 'امنیت و حریم خصوصی داده‌های شبکه:' : 'Network Data Security & Privacy:'}
            </strong>
            {isRtl 
              ? 'تنها اطلاعات مجاز شبکه‌ای (نام مستعار، رتبه، سطح و شاخص‌های آماری فعالیت) در این نما قابل رویت هستند. اطلاعات هویتی KYC، پسوردها و موجودی‌های کیف‌پول خصوصی تحت هیچ شرایطی به اشتراک گذاشته نمی‌شوند.'
              : 'Only authorized network information (pseudonym, rank, level, and performance metrics) are visible here. KYC identity data, passwords, and private wallet balances are never shared under any circumstances.'}
          </div>
        </div>
      </div>

    </div>
  );
};
