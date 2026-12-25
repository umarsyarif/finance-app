import { buttonVariants } from "@/components/ui/button";
import { useAppNavigate } from "@/hooks/use-app-navigate";
import { Link } from "react-router-dom";

export default function NotMatch() {
    const { linkTo } = useAppNavigate();
    return (
        <div className="flex-grow flex items-center justify-center">
            <div className="space-y-4">
                <h2 className="text-8xl mb-4">404</h2>
                <h1 className="text-3xl font-semibold">Oops! Page not found</h1>
                <p className="text-sm text-muted-foreground">We are sorry, but the page you requested was not found</p>
                <Link {...linkTo("/")} className={buttonVariants()}>Back to Home</Link>
            </div>
        </div>
    )
}
