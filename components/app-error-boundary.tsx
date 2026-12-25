'use client';
import React from 'react';
export default class AppErrorBoundary extends React.Component<{children:React.ReactNode},{error:boolean}>{
 state={error:false};static getDerivedStateFromError(){return {error:true}}
 componentDidCatch(error:Error){console.error('Audio interface',error.message)}
 render(){if(this.state.error)return <main className="empty-state" role="alert"><h1>Giao diện vừa gặp lỗi</h1><p>Tiến độ nghe đã lưu vẫn được giữ. Mở lại giao diện để tiếp tục.</p><button className="button" onClick={()=>this.setState({error:false})}>Mở lại giao diện</button><button className="button secondary" onClick={()=>window.location.reload()}>Tải lại trang</button></main>;return this.props.children}
}
