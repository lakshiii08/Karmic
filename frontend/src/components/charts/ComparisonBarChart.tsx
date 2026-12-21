import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface BarPoint {
  label: string;
  value: number;
}

export default function ComparisonBarChart({
  data,
  color = '#f98307',
  valueFormatter,
  height = 240,
}: {
  data: BarPoint[];
  color?: string;
  valueFormatter?: (value: number) => string;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7eaed" />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8694a3' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: '#8694a3' }} axisLine={false} tickLine={false} width={48} />
        <Tooltip
          formatter={(value: number) => (valueFormatter ? valueFormatter(value) : value)}
          cursor={{ fill: '#f6f7f8' }}
          contentStyle={{ borderRadius: 12, border: '1px solid #eceef1', fontSize: 13 }}
        />
        <Bar dataKey="value" fill={color} radius={[6, 6, 0, 0]} maxBarSize={38} />
      </BarChart>
    </ResponsiveContainer>
  );
}
