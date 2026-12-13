import {notFound} from 'next/navigation';import Preview from './preview';
// Development only. ?employee=new shows a fixture employee with no policy, as for anyone added later.
export default async function Page({searchParams}:{searchParams:Promise<{employee?:string}>}){
 if(process.env.NODE_ENV!=='development')notFound();
 const {employee}=await searchParams;
 return <Preview employeeId={employee==='new'?'20000000-0000-4000-8000-000000000002':'20000000-0000-4000-8000-000000000001'}/>;
}
