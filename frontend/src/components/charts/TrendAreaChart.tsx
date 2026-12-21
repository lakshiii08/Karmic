import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface TrendPoint {
  label: string;
  value: number;
}

export default function TrendAreaChart({
  data,
  color = '#1c7052',
  valueFormatter,
  height = 240,
}: {
  data: TrendPoint[];
  color?: string;
  valueFormatter?: (value: number) => string;
  height?: number;
}) {
  const gradientId = `grad-${color.replace('#', '')}`;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={color} stopOpacity={0.35} />
            <stop offset="95%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7eaed" />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8694a3' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: '#8694a3' }} axisLine={false} tickLine={false} width={48} />
        <Tooltip
          formatter={(value: number) => (valueFormatter ? valueFormatter(value) : value)}
          contentStyle={{ borderRadius: 12, border: '1px solid #eceef1', fontSize: 13 }}
        />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2.4} fill={`url(#${gradientId})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
