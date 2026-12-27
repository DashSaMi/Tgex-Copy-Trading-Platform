import React from 'react';
import { useChartTheme } from '../../context/ThemeContext';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export interface EarningsPoint {
  month: string;
  copyTrade: number;
  matrixCommissions: number;
  leadershipPool: number;
  total: number;
  cumulative: number;
  users: number;
}

interface HomeEarningsChartProps {
  data: EarningsPoint[];
  view: 'bar' | 'area';
  language: string;
}

const moneyTick = (val: number) =>
  val >= 1000000 ? `$${(val / 1000000).toFixed(1)}M` : val >= 1000 ? `$${(val / 1000).toFixed(0)}k` : `$${val}`;

export const HomeEarningsChart: React.FC<HomeEarningsChartProps> = ({ data, view, language }) => {
  const fa = language === 'fa';
  const chartTheme = useChartTheme();

  return (
    <ResponsiveContainer width="100%" height="100%">
      {view === 'bar' ? (
        <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 15 }}>
          <defs>
            <linearGradient id="barMatrix" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity={0.9} />
              <stop offset="100%" stopColor="#047857" stopOpacity={0.6} />
            </linearGradient>
            <linearGradient id="barLeadership" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.9} />
              <stop offset="100%" stopColor="#b45309" stopOpacity={0.6} />
            </linearGradient>
            <linearGradient id="barCopy" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.9} />
              <stop offset="100%" stopColor="#1d4ed8" stopOpacity={0.6} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
          <XAxis dataKey="month" stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={{ stroke: chartTheme.axisLine }} />
          <YAxis
            stroke={chartTheme.axis}
            fontSize={11}
            tickLine={false}
            axisLine={{ stroke: chartTheme.axisLine }}
            tickFormatter={moneyTick}
          />
          <Tooltip
            cursor={{ fill: chartTheme.cursorFill }}
            content={({ active, payload, label }) => {
              if (active && payload && payload.length) {
                const point = payload[0].payload as EarningsPoint;
                return (
                  <div className="p-4 rounded-2xl bg-slate-950/95 border border-white/20 shadow-2xl backdrop-blur-xl text-right space-y-2 min-w-[220px]">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-black text-white">{label}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono">
                        {point.users.toLocaleString()} {fa ? 'عضو' : 'Users'}
                      </span>
                    </div>
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between text-emerald-400">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                          {fa ? 'پاداش ۲۰ لایه شبکه:' : '20-Layer Commissions:'}
                        </span>
                        <span className="font-mono font-bold">${point.matrixCommissions.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between text-amber-400">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                          {fa ? 'استخر پاداش لیدرشیپ:' : 'Leadership Pool:'}
                        </span>
                        <span className="font-mono font-bold">${point.leadershipPool.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between text-blue-400">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-400"></span>
                          {fa ? 'سود کپی‌تریدینگ:' : 'Copy-Trade Yield:'}
                        </span>
                        <span className="font-mono font-bold">${point.copyTrade.toLocaleString()}</span>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between font-black text-sm text-white">
                      <span>{fa ? 'مجموع درآمد ماه:' : 'Total Month:'}</span>
                      <span className="text-emerald-400 font-mono">${point.total.toLocaleString()}</span>
                    </div>
                  </div>
                );
              }
              return null;
            }}
          />
          <Bar dataKey="copyTrade" name={fa ? 'سود کپی‌ترید' : 'Copy-Trading'} stackId="a" fill="url(#barCopy)" radius={[0, 0, 0, 0]} />
          <Bar dataKey="matrixCommissions" name={fa ? 'پاداش شبکه ۲۰ سطحی' : '20-Level Network'} stackId="a" fill="url(#barMatrix)" radius={[0, 0, 0, 0]} />
          <Bar dataKey="leadershipPool" name={fa ? 'استخر پاداش لیدری' : 'Leadership Royalty'} stackId="a" fill="url(#barLeadership)" radius={[6, 6, 0, 0]} />
        </BarChart>
      ) : (
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 15 }}>
          <defs>
            <linearGradient id="areaTotal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.6} />
              <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
          <XAxis dataKey="month" stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={{ stroke: chartTheme.axisLine }} />
          <YAxis
            stroke={chartTheme.axis}
            fontSize={11}
            tickLine={false}
            axisLine={{ stroke: chartTheme.axisLine }}
            tickFormatter={moneyTick}
          />
          <Tooltip
            content={({ active, payload, label }) => {
              if (active && payload && payload.length) {
                const point = payload[0].payload as EarningsPoint;
                return (
                  <div className="p-4 rounded-2xl bg-slate-950/95 border border-purple-500/30 shadow-2xl backdrop-blur-xl text-right space-y-2 min-w-[200px]">
                    <div className="text-xs font-black text-purple-300 border-b border-white/10 pb-1">{label}</div>
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>{fa ? 'درآمد ماهانه:' : 'Monthly Income:'}</span>
                      <span className="text-emerald-400 font-mono font-bold">${point.total.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>{fa ? 'سود تجمعی:' : 'Cumulative Yield:'}</span>
                      <span className="text-purple-400 font-mono font-bold">${point.cumulative.toLocaleString()}</span>
                    </div>
                  </div>
                );
              }
              return null;
            }}
          />
          <Area type="monotone" dataKey="cumulative" stroke="#a855f7" strokeWidth={3} fillOpacity={1} fill="url(#areaTotal)" />
        </AreaChart>
      )}
    </ResponsiveContainer>
  );
};
